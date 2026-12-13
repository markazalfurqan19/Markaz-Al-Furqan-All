import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import {
  Boxes,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { downloadCsvClient, getNextSequentialCode, logAuditEvent } from '../lib/markazDb.ts';
import { exportAssetInventoryPdf } from '../lib/pdfReports.ts';
import { t } from '../shared/i18n.ts';
import type { NavFocusState } from '../shared/navigationSchema.ts';
import { formatETB, summarizeAssetInventory, todayISOEthiopia } from '../shared/quranData.ts';
import type {
  AssetCategory,
  AssetCondition,
  AssetItem,
  AssetStatus,
  MarkazLanguage,
  UserProfile,
} from '../shared/types.ts';
import { BulkImportModal } from './BulkImportModal.tsx';
import { PrintSchoolFooter, PrintSchoolHeader } from './PwaControls.tsx';

const ASSET_CATEGORIES: Array<{ value: AssetCategory; label: string }> = [
  { value: 'furniture', label: 'Furniture & Desks' },
  { value: 'mushaf_books', label: 'Mushafs & Kitaabs' },
  { value: 'electronics', label: 'Electronics & Computers' },
  { value: 'audio_visual', label: 'Audio / Sound & Projector' },
  { value: 'facility', label: 'Masjid / Classroom Facility' },
  { value: 'stationery', label: 'Stationery & Teaching Supplies' },
  { value: 'other', label: 'Other Asset' },
];

const BRANCH_LOCATIONS = [
  'D01 — Damee Masjiid-Annuur',
  "D02 — Damee Tadriisul-Qur'aan",
  'D03 — Damee Masjiidul-Hayaat',
  'D04 — Damee Masjiid-Assalaam',
  'D05 — Damee Al-Furqaan Academy',
  'D06 — Damee Al-Furqaan Halaqaa',
  'Online Teaching Studio',
  'Markaz Main Office / Store',
];

export const AssetsModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  assets: AssetItem[];
  navFocus?: NavFocusState | null;
}> = ({ lang, user, assets, navFocus }) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (!navFocus || (navFocus.subItemId !== 'lib_inv' && navFocus.menuId !== 'menu_assets')) return;
    if (navFocus.subMode === 'register') {
      setShowForm(true);
      setStatusFilter('all');
    } else if (navFocus.subMode === 'maintenance') {
      setShowForm(false);
      setStatusFilter('maintenance');
    } else if (navFocus.subMode === 'disposal') {
      setShowForm(false);
      setStatusFilter('retired');
    } else {
      setShowForm(false);
      setStatusFilter('all');
    }
  }, [navFocus]);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Registration / Edit Form State
  const [name, setName] = useState('');
  const [category, setCategory] = useState<AssetCategory>('furniture');
  const [branchOrLocation, setBranchOrLocation] = useState(BRANCH_LOCATIONS[0]);
  const [custodianName, setCustodianName] = useState(user.displayName);
  const [serialNumber, setSerialNumber] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitValueETB, setUnitValueETB] = useState('1500');
  const [condition, setCondition] = useState<AssetCondition>('new');
  const [status, setStatus] = useState<AssetStatus>('in_use');
  const [acquiredDate, setAcquiredDate] = useState(todayISOEthiopia());
  const [notes, setNotes] = useState('');

  const canWriteAssets = [
    'super_admin',
    'director',
    'registrar',
    'accountant',
    'librarian',
  ].includes(user.role);
  const canDeleteAssets = ['super_admin', 'director'].includes(user.role);

  const summary = useMemo(() => summarizeAssetInventory(assets), [assets]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets
      .filter((a) => {
        if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (!q) return true;
        return (
          a.assetCode.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.branchOrLocation.toLowerCase().includes(q) ||
          a.custodianName.toLowerCase().includes(q) ||
          (a.serialNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [assets, search, categoryFilter, statusFilter]);

  const resetForm = () => {
    setEditingAssetId(null);
    setName('');
    setCategory('furniture');
    setBranchOrLocation(BRANCH_LOCATIONS[0]);
    setCustodianName(user.displayName);
    setSerialNumber('');
    setQuantity('1');
    setUnitValueETB('1500');
    setCondition('new');
    setStatus('in_use');
    setAcquiredDate(todayISOEthiopia());
    setNotes('');
  };

  const openEditAsset = (item: AssetItem) => {
    setEditingAssetId(item.id);
    setName(item.name);
    setCategory(item.category);
    setBranchOrLocation(item.branchOrLocation || BRANCH_LOCATIONS[0]);
    setCustodianName(item.custodianName || user.displayName);
    setSerialNumber(item.serialNumber || '');
    setQuantity(String(item.quantity));
    setUnitValueETB(String(item.unitValueETB));
    setCondition(item.condition);
    setStatus(item.status);
    setAcquiredDate(item.acquiredDate || todayISOEthiopia());
    setNotes(item.notes || '');
    setShowForm(true);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteAssets) return;
    setSaving(true);
    const qty = Math.max(0, Number(quantity) || 0);
    const unitVal = Math.max(0, Number(unitValueETB) || 0);
    const totalVal = Number((qty * unitVal).toFixed(2));
    const now = new Date().toISOString();

    try {
      if (editingAssetId) {
        const existing = assets.find((a) => a.id === editingAssetId);
        await updateDoc(doc(db, 'assets', editingAssetId), {
          assetCode: existing?.assetCode || (await getNextSequentialCode('assets', 'AFQ-AST')),
          name: name.trim(),
          category,
          branchOrLocation: branchOrLocation.trim(),
          custodianName: custodianName.trim(),
          serialNumber: serialNumber.trim(),
          quantity: qty,
          unitValueETB: unitVal,
          totalValueETB: totalVal,
          condition,
          status,
          acquiredDate,
          notes: notes.trim(),
          updatedAt: now,
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'UPDATE_ASSET',
          entity: 'assets',
          entityId: editingAssetId,
          summary: `Updated asset ${existing?.assetCode || editingAssetId} (${name.trim()}, qty=${qty})`,
        });
      } else {
        const assetCode = await getNextSequentialCode('assets', 'AFQ-AST');
        const ref = await addDoc(collection(db, 'assets'), {
          assetCode,
          name: name.trim(),
          category,
          branchOrLocation: branchOrLocation.trim(),
          custodianName: custodianName.trim(),
          serialNumber: serialNumber.trim(),
          quantity: qty,
          unitValueETB: unitVal,
          totalValueETB: totalVal,
          condition,
          status,
          acquiredDate,
          notes: notes.trim(),
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'REGISTER_ASSET',
          entity: 'assets',
          entityId: ref.id,
          summary: `Registered asset ${assetCode} (${name.trim()}, ${totalVal} ETB)`,
        });
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      handleFirestoreError(
        err,
        editingAssetId ? OperationType.UPDATE : OperationType.CREATE,
        editingAssetId ? `assets/${editingAssetId}` : 'assets'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatusUpdate = async (item: AssetItem, nextStatus: AssetStatus) => {
    try {
      await updateDoc(doc(db, 'assets', item.id), {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assets/${item.id}`);
    }
  };

  const handleQuickConditionUpdate = async (item: AssetItem, nextCond: AssetCondition) => {
    try {
      await updateDoc(doc(db, 'assets', item.id), {
        condition: nextCond,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assets/${item.id}`);
    }
  };

  const handleDeleteAsset = async (item: AssetItem) => {
    if (!canDeleteAssets) return;
    try {
      await deleteDoc(doc(db, 'assets', item.id));
      await logAuditEvent({
        actorRole: user.role,
        action: 'DELETE_ASSET',
        entity: 'assets',
        entityId: item.id,
        summary: `Deleted asset ${item.assetCode} (${item.name})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `assets/${item.id}`);
    }
  };

  const handleExportPdf = async () => {
    setPdfBusy(true);
    try {
      await exportAssetInventoryPdf({
        assets: filteredAssets,
        totalUnits: summary.totalUnits,
        totalValuationETB: summary.totalValuationETB,
      });
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="no-print grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-semibold text-[#4A6355]">Registered Assets</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#0B3D2E]">
            {summary.totalRecords}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-semibold text-[#4A6355]">Total Inventory Units</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#145A32]">
            {summary.totalUnits}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-semibold text-[#4A6355]">Inventory Valuation</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-bold text-[#0B3D2E]">
            {formatETB(summary.totalValuationETB, lang)}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-semibold text-[#4A6355]">Maintenance / Repair Needed</p>
          <p className="mt-1.5 flex items-center gap-2 font-mono-tabular text-2xl font-bold text-amber-700">
            <Wrench className="h-5 w-5" />
            <span>{summary.maintenanceCount + summary.damagedCount}</span>
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-white p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#4A6355]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, item, branch, custodian..."
              className="w-full rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] py-2 pr-3 pl-9 text-xs outline-none focus:border-[#145A32]"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 text-xs font-medium"
          >
            <option value="all">{t(lang, 'filterAll')} Categories</option>
            {ASSET_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 text-xs font-medium"
          >
            <option value="all">{t(lang, 'filterAll')} Status</option>
            <option value="in_use">In Use</option>
            <option value="available">Available</option>
            <option value="maintenance">Maintenance</option>
            <option value="retired">Retired</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsvClient(
                `alfurqaan-assets-${todayISOEthiopia()}.csv`,
                [
                  'Asset Code',
                  'Name',
                  'Category',
                  'Branch / Location',
                  'Custodian',
                  'Serial No',
                  'Quantity',
                  'Unit ETB',
                  'Total ETB',
                  'Condition',
                  'Status',
                  'Acquired Date',
                ],
                filteredAssets.map((a) => [
                  a.assetCode,
                  a.name,
                  a.category,
                  a.branchOrLocation,
                  a.custodianName,
                  a.serialNumber || '',
                  a.quantity,
                  a.unitValueETB,
                  a.totalValueETB,
                  a.condition,
                  a.status,
                  a.acquiredDate,
                ])
              )
            }
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t(lang, 'exportCsv')}</span>
          </button>

          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void handleExportPdf()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-2 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF] disabled:opacity-60 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{pdfBusy ? t(lang, 'loading') : t(lang, 'exportPdf')}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t(lang, 'printReport')}</span>
          </button>

          {canWriteAssets && (
            <>
              <button
                type="button"
                onClick={() => setShowBulkImport(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-2 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF] whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{t(lang, 'bulkImport')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (showForm && editingAssetId) {
                    resetForm();
                  } else {
                    setShowForm((v) => !v);
                  }
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(lang, 'registerAsset')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Add / Edit Asset Form */}
      {showForm && canWriteAssets && (
        <form
          onSubmit={handleSaveAsset}
          className="no-print rounded-xl border border-[#C49A45]/65 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#EAF3ED] pb-3">
            <div className="flex items-center gap-2">
              <Boxes className="h-4 w-4 text-[#145A32]" />
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {editingAssetId ? 'Edit Asset Record' : t(lang, 'registerAsset')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="rounded-lg p-1 text-[#4A6355] hover:bg-[#EAF3ED]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Asset Item Name *</label>
              <input
                required
                placeholder="e.g., Wooden Qur’an Rahal Stand / Sound System"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AssetCategory)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                {ASSET_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Branch / Location *</label>
              <input
                list="alfurqaan-branches"
                required
                value={branchOrLocation}
                onChange={(e) => setBranchOrLocation(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <datalist id="alfurqaan-branches">
                {BRANCH_LOCATIONS.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Custodian / Responsible *</label>
              <input
                required
                value={custodianName}
                onChange={(e) => setCustodianName(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Serial / Tag Number</label>
              <input
                placeholder="Optional SN / Tag"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Quantity *</label>
              <input
                type="number"
                min={0}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Unit Value (ETB) *</label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={unitValueETB}
                onChange={(e) => setUnitValueETB(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Condition</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as AssetCondition)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
                <option value="damaged">Damaged</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Operational Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AssetStatus)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                <option value="in_use">In Use</option>
                <option value="available">Available in Store</option>
                <option value="maintenance">In Maintenance</option>
                <option value="retired">Retired</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Acquired Date</label>
              <input
                type="date"
                value={acquiredDate}
                onChange={(e) => setAcquiredDate(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Computed Total (ETB)</label>
              <div className="flex h-[34px] items-center rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-3 font-mono-tabular text-xs font-bold text-[#145A32]">
                {formatETB((Number(quantity) || 0) * (Number(unitValueETB) || 0), lang)}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="mb-1 block text-xs font-semibold">Notes</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Warranty, room placement, or repair details..."
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="rounded-lg border border-[#D6E3DA] px-4 py-2 text-xs font-semibold text-[#4A6355]"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
            >
              {saving ? t(lang, 'loading') : t(lang, 'save')}
            </button>
          </div>
        </form>
      )}

      {/* Inventory Table (Printable) */}
      <div className="print-container overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
        <PrintSchoolHeader
          lang={lang}
          documentTitle={t(lang, 'assetsTitle')}
          subtitle={`Items: ${filteredAssets.length} · Total Units: ${summary.totalUnits} · Valuation: ${formatETB(summary.totalValuationETB, lang)}`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4] text-[#4A6355]">
              <tr>
                <th className="px-4 py-3 font-semibold">Asset Code</th>
                <th className="px-4 py-3 font-semibold">Item & Branch</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Custodian</th>
                <th className="px-4 py-3 text-right font-semibold">Qty</th>
                <th className="px-4 py-3 text-right font-semibold">Total Value</th>
                <th className="px-4 py-3 font-semibold">Condition</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                {canWriteAssets && <th className="no-print px-4 py-3 text-right font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF3ED]">
              {filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[#4A6355]">
                    {t(lang, 'noRecords')}
                  </td>
                </tr>
              ) : (
                filteredAssets.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F9FBF9]">
                    <td className="px-4 py-3 font-mono-tabular font-bold text-[#145A32]">
                      {item.assetCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0B3D2E]">{item.name}</p>
                      <p className="text-[11px] text-[#4A6355]">
                        {item.branchOrLocation}
                        {item.serialNumber ? ` · SN: ${item.serialNumber}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#334E3F]">
                      {ASSET_CATEGORIES.find((c) => c.value === item.category)?.label || item.category}
                    </td>
                    <td className="px-4 py-3 text-[#334E3F]">{item.custodianName}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                      {item.quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#0B3D2E]">
                      {formatETB(item.totalValueETB, lang)}
                    </td>
                    <td className="px-4 py-3">
                      {canWriteAssets ? (
                        <select
                          value={item.condition}
                          onChange={(e) =>
                            void handleQuickConditionUpdate(item, e.target.value as AssetCondition)
                          }
                          className="rounded border border-[#D6E3DA] bg-[#F9FBF9] px-2 py-1 text-[11px] font-medium"
                        >
                          <option value="new">New</option>
                          <option value="good">Good</option>
                          <option value="fair">Fair</option>
                          <option value="needs_repair">Needs Repair</option>
                          <option value="damaged">Damaged</option>
                        </select>
                      ) : (
                        <span className="capitalize">{item.condition.replace('_', ' ')}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {canWriteAssets ? (
                        <select
                          value={item.status}
                          onChange={(e) =>
                            void handleQuickStatusUpdate(item, e.target.value as AssetStatus)
                          }
                          className="rounded border border-[#D6E3DA] bg-[#F9FBF9] px-2 py-1 text-[11px] font-medium"
                        >
                          <option value="in_use">In Use</option>
                          <option value="available">Available</option>
                          <option value="maintenance">Maintenance</option>
                          <option value="retired">Retired</option>
                        </select>
                      ) : (
                        <span className="capitalize">{item.status.replace('_', ' ')}</span>
                      )}
                    </td>
                    {canWriteAssets && (
                      <td className="no-print px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditAsset(item)}
                            className="inline-flex items-center gap-1 rounded border border-[#D6E3DA] px-2 py-1 text-[11px] font-semibold text-[#0B3D2E] hover:border-[#145A32]"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>{t(lang, 'edit')}</span>
                          </button>
                          {canDeleteAssets && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAsset(item)}
                              className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                              title="Delete asset"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PrintSchoolFooter lang={lang} />
      </div>

      {showBulkImport && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="assets"
          students={[]}
          halaqahs={[]}
          onClose={() => setShowBulkImport(false)}
        />
      )}
    </div>
  );
};

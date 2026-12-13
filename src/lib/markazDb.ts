import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromCache,
  runTransaction,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  formatSequentialCode,
  OFFICIAL_DAMEE_BARNOOTAA,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import {
  BranchDepartment,
  GeneralProfileData,
  InstitutionSettings,
  MarkazLanguage,
  PortalProgram,
  PortalTeacherSchedule,
  StaffMember,
  UserProfile,
  UserRole,
} from '../shared/types.ts';
import {
  db,
  ensureFirestoreOnline,
  firebaseAuth,
  handleFirestoreError,
  OperationType,
} from './firebase.ts';

export const SUPER_ADMIN_EMAIL = 'markazalfurqan19@gmail.com';

export interface OfficialStaffDirectoryEntry {
  docId: string;
  staffCode: string;
  mergedStaffCodes: string;
  fullName: string;
  aliases: string[];
  branchCodes: string[];
  branchCode: string;
  phone: string;
  jobTitle: string;
  role: UserRole;
  teachingSubjects: string;
  levelOrRank: string;
  qualification: string;
  group: 'academy' | 'halaqah';
}

export const OFFICIAL_STAFF_DIRECTORY: OfficialStaffDirectoryEntry[] = [
  {
    docId: 'ust-01',
    staffCode: 'TC-001',
    mergedStaffCodes: 'TC-001, TC-025, TC-028',
    fullName: 'Kadir Hamza Siyum',
    aliases: ['Kadir Hamza Siyum', 'Ustaaz Kadir Hamza Siyum'],
    branchCodes: ['D01', 'D02', 'D05'],
    branchCode: 'D01, D02, D05',
    phone: '935097339',
    jobTitle: 'Barsiisaa fi Hogganaa',
    role: 'director',
    teachingSubjects: 'Hifzii, Tajwiidaa, Siiraa, Fiqhii',
    levelOrRank: 'Digrii',
    qualification: 'Digrii',
    group: 'academy',
  },
  {
    docId: 'ust-02',
    staffCode: 'TC-002',
    mergedStaffCodes: 'TC-002, TC-027, TC-029',
    fullName: 'Mahdii Nuure Ahmad',
    aliases: ['Mahdii Nuuree Ahmad', 'Mahdii Nuure Ahmad'],
    branchCodes: ['D01', 'D02', 'D06'],
    branchCode: 'D01, D02, D06',
    phone: '934116570',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Talqiinaa fi Tajwiidaa, Qur'aana Ijaan",
    levelOrRank: "Ijaazaa Qur'aanaa",
    qualification: "Ijaazaa Qur'aanaa",
    group: 'halaqah',
  },
  {
    docId: 'ust-03',
    staffCode: 'TC-003',
    mergedStaffCodes: 'TC-003',
    fullName: 'Nasir Yuusuf Hasan',
    aliases: ['Nasir Yuusuf Hasan'],
    branchCodes: ['D01'],
    branchCode: 'D01',
    phone: '722953674',
    jobTitle: 'Barsiisuu fi Qindeessuu',
    role: 'muallim',
    teachingSubjects: 'Talqiinaa fi Tajwiidaa',
    levelOrRank: "Ijaazaa Qur'aanaa",
    qualification: "Ijaazaa Qur'aanaa",
    group: 'halaqah',
  },
  {
    docId: 'ust-04',
    staffCode: 'TC-004',
    mergedStaffCodes: 'TC-004',
    fullName: 'Ammaar Ibrahim Hasan',
    aliases: ['Ammaar Ibrahim Hasan'],
    branchCodes: ['D01'],
    branchCode: 'D01',
    phone: '936968230',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: 'Hifzii',
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-05',
    staffCode: 'TC-005',
    mergedStaffCodes: 'TC-005, TC-026, TC-030',
    fullName: 'Fahmii Ahmad Jamal',
    aliases: ['Fahmii Ahmad Jamal'],
    branchCodes: ['D01', 'D02', 'D06'],
    branchCode: 'D01, D02, D06',
    phone: '941667980',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Hifzii, Qur'aana Ijaa fi Hifzii",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-06',
    staffCode: 'TC-006',
    mergedStaffCodes: 'TC-006',
    fullName: 'Ibsaa Mdnuur',
    aliases: ['Ibsaa Mohammed-nuur', 'Ibsaa Mdnuur'],
    branchCodes: ['D01'],
    branchCode: 'D01',
    phone: '906160284',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Hifzii Qur'aanaa",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-07',
    staffCode: 'TC-007',
    mergedStaffCodes: 'TC-007',
    fullName: 'Nuuree Ahmadin Muumme',
    aliases: ['Nuuree Ahmadin Muumme'],
    branchCodes: ['D01'],
    branchCode: 'D01',
    phone: '903786502',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Hifzii Qur'aanaa",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-08',
    staffCode: 'TC-008',
    mergedStaffCodes: 'TC-008',
    fullName: 'Lammi Misbaah Aadem',
    aliases: ['Lammi Misbaah Aadem'],
    branchCodes: ['D03'],
    branchCode: 'D03',
    phone: '903349206',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Hifzii Qur'aanaa",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-09',
    staffCode: 'TC-009',
    mergedStaffCodes: 'TC-009',
    fullName: 'Hassan Hussen Ahmad',
    aliases: ['Hassan Hussen Ahmad'],
    branchCodes: ['D03'],
    branchCode: 'D03',
    phone: '950184666',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Hifzii Qur'aanaa",
    levelOrRank: "Hifzii Qur'aanaa",
    qualification: "Hifzii Qur'aanaa",
    group: 'halaqah',
  },
  {
    docId: 'ust-10',
    staffCode: 'TC-010',
    mergedStaffCodes: 'TC-010',
    fullName: 'Aliyi Ahmad Umar',
    aliases: ['Aliyi Ahmad Umar'],
    branchCodes: ['D04'],
    branchCode: 'D04',
    phone: '982879105',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Hifzii Qur'aanaa",
    levelOrRank: "Hifzii Qur'aanaa",
    qualification: "Hifzii Qur'aanaa",
    group: 'halaqah',
  },
  {
    docId: 'ust-11',
    staffCode: 'TC-011',
    mergedStaffCodes: 'TC-011',
    fullName: 'Tamaam Aliyi Haajii',
    aliases: ['Tamaam Aliyi Haajii'],
    branchCodes: ['D04'],
    branchCode: 'D04',
    phone: '722399394',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Hifzii Qur'aanaa",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-12',
    staffCode: 'TC-012',
    mergedStaffCodes: 'TC-012',
    fullName: 'Riyaad Misbaah Ibrahim',
    aliases: ['Riyaad Misbaah Ibrahim'],
    branchCodes: ['D04'],
    branchCode: 'D04',
    phone: '930721889',
    jobTitle: 'Barsiisaa Kitaabaa',
    role: 'muallim',
    teachingSubjects: 'Fiqhii',
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'academy',
  },
  {
    docId: 'ust-13',
    staffCode: 'TC-013',
    mergedStaffCodes: 'TC-013',
    fullName: 'Farhaan Ahmad Hashim',
    aliases: ['Farhaan Ahmad Hashim'],
    branchCodes: ['D02'],
    branchCode: 'D02',
    phone: '943240452',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Qur'aana Ijaan",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'academy',
  },
  {
    docId: 'ust-14',
    staffCode: 'TC-014',
    mergedStaffCodes: 'TC-014',
    fullName: 'Salman Abdu Laxif',
    aliases: ['Salman Abdu Laxif'],
    branchCodes: ['D02'],
    branchCode: 'D02',
    phone: '932253695',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Qur'aana Ijaan",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'academy',
  },
  {
    docId: 'ust-15',
    staffCode: 'TC-015',
    mergedStaffCodes: 'TC-015',
    fullName: 'Aadil Md',
    aliases: ['Aadil Mohammed', 'Aadil Md'],
    branchCodes: ['D02'],
    branchCode: 'D02',
    phone: '940769139',
    jobTitle: 'Barsiisaa Kitaabaa',
    role: 'muallim',
    teachingSubjects: 'Siiraa',
    levelOrRank: "Hifzii Qur'aanaa",
    qualification: "Hifzii Qur'aanaa",
    group: 'academy',
  },
  {
    docId: 'ust-16',
    staffCode: 'TC-016',
    mergedStaffCodes: 'TC-016',
    fullName: 'Rayyaan Md',
    aliases: ['Rayyaan Mohammed', 'Rayyaan Md'],
    branchCodes: ['D02'],
    branchCode: 'D02',
    phone: '988968130',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Qur'aana Ijaan",
    levelOrRank: "Hifzii Qur'aanaa",
    qualification: "Hifzii Qur'aanaa",
    group: 'academy',
  },
  {
    docId: 'ust-17',
    staffCode: 'TC-017',
    mergedStaffCodes: 'TC-017',
    fullName: 'Abdulmanan Mahmud Umar',
    aliases: ['Abdulmanan Mahmud Umar'],
    branchCodes: ['D05'],
    branchCode: 'D05',
    phone: '924181863',
    jobTitle: 'Barsiisaa Kitaabaa',
    role: 'muallim',
    teachingSubjects: 'Siiraa',
    levelOrRank: 'Digrii',
    qualification: 'Digrii',
    group: 'academy',
  },
  {
    docId: 'ust-18',
    staffCode: 'TC-018',
    mergedStaffCodes: 'TC-018',
    fullName: 'Huzeeyfaa Aadam Hasan',
    aliases: ['Huzeeyfaa Aadam Hasan'],
    branchCodes: ['D05'],
    branchCode: 'D05',
    phone: '912997079',
    jobTitle: 'Barsiisaa Kitaabaa',
    role: 'muallim',
    teachingSubjects: 'Aqiidaa',
    levelOrRank: "Jaami'aa",
    qualification: "Jaami'aa",
    group: 'academy',
  },
  {
    docId: 'ust-19',
    staffCode: 'TC-019',
    mergedStaffCodes: 'TC-019',
    fullName: 'Abdulhakim Ahmad Abdurahman',
    aliases: ['Abdulhakim Ahmad Abdurahman'],
    branchCodes: ['D06'],
    branchCode: 'D06',
    phone: '929257934',
    jobTitle: 'Barsiisaa Kitaabaa',
    role: 'muallim',
    teachingSubjects: 'Tafsiiraa, Usuula',
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'academy',
  },
  {
    docId: 'ust-20',
    staffCode: 'TC-020',
    mergedStaffCodes: 'TC-020',
    fullName: 'Jamal Abdulle Adam',
    aliases: ['Jamal Abdulle Adam'],
    branchCodes: ['D02'],
    branchCode: 'D02',
    phone: '985868703',
    jobTitle: 'Barsiisaa Kitaabaa',
    role: 'muallim',
    teachingSubjects: 'Usuula, Buluugaa, Riyaadaa',
    levelOrRank: "Hifzii Qur'aanaa",
    qualification: "Hifzii Qur'aanaa",
    group: 'academy',
  },
  {
    docId: 'ust-21',
    staffCode: 'TC-021',
    mergedStaffCodes: 'TC-021',
    fullName: 'Yahyaa Zeeyni Bushraa',
    aliases: ['Yahyaa Zeeyni Bushraa'],
    branchCodes: ['D06'],
    branchCode: 'D06',
    phone: '915881541',
    jobTitle: 'Barsiisaa Kitaabaa',
    role: 'muallim',
    teachingSubjects: 'Buluugaa fi Riyaadaa',
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'academy',
  },
  {
    docId: 'ust-22',
    staffCode: 'TC-022',
    mergedStaffCodes: 'TC-022',
    fullName: 'Jafar Abdallah Musa',
    aliases: ['Jafar Abdallah Musa'],
    branchCodes: ['D06'],
    branchCode: 'D06',
    phone: '914992080',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Qur'aana Ijaan",
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-23',
    staffCode: 'TC-023',
    mergedStaffCodes: 'TC-023',
    fullName: 'Ilyas Ahmad Arabuu',
    aliases: ['Ilyas Ahmad Arabuu'],
    branchCodes: ['D06'],
    branchCode: 'D06',
    phone: '915846720',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: "Qur'aana Ijaan",
    levelOrRank: "Hifzii Qur'aanaa",
    qualification: "Hifzii Qur'aanaa",
    group: 'halaqah',
  },
  {
    docId: 'ust-24',
    staffCode: 'TC-024',
    mergedStaffCodes: 'TC-024',
    fullName: 'Ramadan Usman Ahmad',
    aliases: ['Ramadan Usman Ahmad'],
    branchCodes: ['D06'],
    branchCode: 'D06',
    phone: '925576706',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: 'Tajwiidaa fi Talqiinaa',
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
  {
    docId: 'ust-25',
    staffCode: 'TC-031',
    mergedStaffCodes: 'TC-031',
    fullName: 'Kaalid Qaasim',
    aliases: ['Kaalid Qaasim'],
    branchCodes: ['D04'],
    branchCode: 'D04',
    phone: '(Hin ibsamne)',
    jobTitle: "Barsiisaa Qur'aanaa",
    role: 'muallim',
    teachingSubjects: 'Hifzii',
    levelOrRank: 'Leenjii Barsiisummaa',
    qualification: 'Leenjii Barsiisummaa',
    group: 'halaqah',
  },
];

export const OFFICIAL_ALFURQAAN_PROGRAMS: PortalProgram[] = [
  {
    id: 'prog-hifzii-quraanaa',
    numberLabel: '1',
    title: 'HIFZII QURAANAA',
    subItems: [],
    description: 'Sagantaa Hifzii Qur’aanaa guutuu fi yeroo muraasaa (Full & Part-Time Hifz).',
  },
  {
    id: 'prog-muraajaaa',
    numberLabel: '2',
    title: "MURAAJA'AA",
    subItems: [],
    description: 'Sagantaa irra-deebii fi cimsuu Hifzii (Sabqi & Manzil Revision).',
  },
  {
    id: 'prog-tajwiida',
    numberLabel: '3',
    title: 'TAJWIIDA/TALQIINA',
    subItems: [],
    description: 'Seera qaraatii Qur’aanaa, Talqiina, Makharij fi Ahkaam Tajwiidaa.',
  },
  {
    id: 'prog-jazarii',
    numberLabel: '4',
    title: 'JAZARII',
    subItems: [],
    description: 'Barnoota kitaaba Al-Muqaddimah Al-Jazariyyah irratti xiyyeeffatu.',
  },
  {
    id: 'prog-tuhfaa',
    numberLabel: '5',
    title: 'TUHFAA',
    subItems: [],
    description: 'Barnoota Tuhfatul-Atfaal fi seera Tajwiidaa bu’uuraa.',
  },
  {
    id: 'prog-fiqhii',
    numberLabel: '6',
    title: 'FIQHII',
    subItems: [],
    description: 'Barnoota Fiq’hii Islaamaa, Ibaadaa fi Mu’aamalaa.',
  },
  {
    id: 'prog-siiraa',
    numberLabel: '7',
    title: 'SIIRAA',
    subItems: [],
    description: 'Seenaa Ergamaa Rabbii (SAW) fi Sahaabotaa.',
  },
  {
    id: 'prog-quraana-ijaan',
    numberLabel: '8',
    title: "QUR'AANA IJAAN",
    subItems: [],
    description: 'Barnoota Qur’aanaa ilaalchaan (Nazirah) fi qajeelfama dubbisuu.',
  },
  {
    id: 'prog-usuula',
    numberLabel: '9',
    title: 'USUULA',
    subItems: [],
    description: 'Barnoota Usuulul-Fiq’hii fi bu’uuraalee Shari’aa.',
  },
  {
    id: 'prog-buluuga',
    numberLabel: '10',
    title: 'BULUUGA',
    subItems: [],
    description: 'Kitaaba Hadiisaa Buluugul-Maraam fi hubannoo isaa.',
  },
  {
    id: 'prog-riyaada',
    numberLabel: '11',
    title: 'RIYAADA',
    subItems: [],
    description: 'Kitaaba Riyaadus-Saalihiin fi tarbiyaa amala gaarii.',
  },
  {
    id: 'prog-tafsiira',
    numberLabel: '12',
    title: 'TAFSIIRA',
    subItems: [],
    description: 'Hiikkaa fi Tafsiira Qur’aana Kabajamaa.',
  },
  {
    id: 'prog-aqiidaa',
    numberLabel: '13',
    title: 'AQIIDAA',
    subItems: [],
    description: 'Barnoota Aqiidaa Islaamaa qulqulluu fi Towhiidaa.',
  },
];

export const OFFICIAL_ALFURQAAN_TEACHERS: PortalTeacherSchedule[] = [...OFFICIAL_STAFF_DIRECTORY]
  .sort((a, b) => a.fullName.localeCompare(b.fullName))
  .map((entry, idx) => ({
    id: entry.docId,
    group: entry.group,
    numberLabel: String(idx + 1),
    teacherName: entry.fullName,
    subjectAndSchedule: `${entry.teachingSubjects} · ${entry.branchCode} (${entry.mergedStaffCodes})`,
  }));

export const DEFAULT_INSTITUTION_SETTINGS: InstitutionSettings = {
  institutionNameOm: 'GIDDU-GALA HIFZII QUR’AANAA AL-FURQAAN',
  institutionNameAr: 'مَرْكَزُ الْفُرْقَانِ لِتَحْفِيظِ الْقُرْآنِ الْكَرِيمِ',
  institutionNameEn: 'Al-Furqaan Qur’an Memorization Centre',
  location: 'Chiro – West Hararghe – Oromia – Ethiopia',
  contactPhone: '+251935097339',
  contactEmail: 'markazalfurqan19@gmail.com',
  contactHandle: '@markazulfurqaan44',
  directorName: 'Ustaaz Kadir Hamza Siyum',
  supervisorName: 'Sh/Muhammed Abdurehman',
  mottoOm: 'Sirna Bulchiinsa Markazaa Idil-Addunyaa',
  mottoEn: 'International Qur’an & Islamic Studies Centre',
  defaultLanguage: 'om',
  hijriDisplayEnabled: true,
  activeAcademicYear: '2026 / 1447H',
  activeTerm: 'Term 1',
  dashboardNotice: '',
  gradingScale: {
    mumtazMin: 90,
    jayyidJiddanMin: 80,
    jayyidMin: 70,
    maqbulMin: 60,
  },
};

export const DEFAULT_GENERAL_PROFILE: GeneralProfileData = {
  headlineOm: 'GIDDU-GALA BARNOOTAA FI HIFZII QUR’AANAA AL-FURQAAN',
  headlineAr: 'مَرْكَزُ الْفُرْقَانِ لِلتَّعْلِيمِ وَتَحْفِيظِ الْقُرْآنِ الْكَرِيمِ',
  headlineEn: 'Al-Furqaan Islamic & Qur’an Education Centre',
  overviewMessage:
    'Baga gara fuula odeeffannoo waliigalaa Giddu-Gala Barnootaa Al-Furqaan nagaan dhuftan! Sagantaalee barnootaa 13 Idilee (Qaamaan) fi Online, Ustaazoota keenya 25 muuxannoo qaban, dameelee keenya 6 (D01–D06) fi kuusaa kitaabota/PPT/PDF asirraa argattu.',
  deliveryModes: ['A. Idilee (Qaamaan)', 'B. Online'],
  programs: OFFICIAL_ALFURQAAN_PROGRAMS,
  branches: OFFICIAL_DAMEE_BARNOOTAA.map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    deliveryMode: b.deliveryMode,
    locationNote: b.locationNote,
  })),
  teachers: OFFICIAL_ALFURQAAN_TEACHERS,
  announcements: [
    {
      id: 'ann-welcome',
      title: 'Beeksisa Galmee Barnootaa Idilee fi Online',
      body: 'Barattoonni haaraa Sagantaalee Barnootaa Al-Furqaan 13 (Hifzii Quraanaa, Muraaja’aa, Tajwiida/Talqiina, Jazarii, Tuhfaa, Fiqhii, Siiraa, Qur’aana Ijaan, Usuula, Buluuga, Riyaada, Tafsiira fi Aqiidaa) dameelee D01–D06 irratti galmaa’uu barbaaddan bilbila +251935097339 ykn Telegram/WhatsApp @markazulfurqaan44 irratti nu qunnamaa.',
      pinned: true,
      publishedAt: '2026-11-16',
    },
  ],
  socialLinks: [
    {
      id: 'soc-contact',
      platform: 'phone',
      label: 'Contact, Telegram And WhatsApp',
      handleOrNumber: '+251935097339',
      url: 'tel:+251935097339',
    },
    {
      id: 'soc-wa',
      platform: 'whatsapp',
      label: 'WhatsApp Direct',
      handleOrNumber: '+251935097339',
      url: 'https://wa.me/251935097339',
    },
    {
      id: 'soc-tg',
      platform: 'telegram',
      label: 'Telegram Channel & Contact',
      handleOrNumber: '@markazulfurqaan44',
      url: 'https://t.me/markazulfurqaan44',
    },
    {
      id: 'soc-tiktok',
      platform: 'tiktok',
      label: 'TikTok (@markazulfurqaan44)',
      handleOrNumber: '@markazulfurqaan44',
      url: 'https://www.tiktok.com/@markazulfurqaan44?is_from_webapp=1&sender_device=pc',
    },
    {
      id: 'soc-youtube',
      platform: 'youtube',
      label: 'YouTube (@kadirhamzasiyum)',
      handleOrNumber: '@kadirhamzasiyum',
      url: 'https://www.youtube.com/@kadirhamzasiyum',
    },
  ],
  primaryContactPhone: '+251935097339',
  primaryHandle: '@markazulfurqaan44',
};

const LEGACY_PROGRAM_IDS = new Set(['prog-quran-ijaan', 'prog-quran-hifz', 'prog-sharia']);
const LEGACY_TEACHER_IDS = new Set(['tch-acad-1', 'tch-acad-2', 'tch-acad-3', 'tch-hlq-1', 'tch-hlq-2']);
const LEGACY_BRANCH_IDS = new Set(['br-1', 'br-2', 'br-3', 'br-4', 'br-5']);

export function normalizeGeneralProfileWithOfficialLists(
  raw?: Partial<GeneralProfileData> | null
): GeneralProfileData {
  if (!raw) return DEFAULT_GENERAL_PROFILE;
  const merged: GeneralProfileData = {
    ...DEFAULT_GENERAL_PROFILE,
    ...raw,
  };
  const isLegacyProgramsOnly =
    Array.isArray(raw.programs) &&
    raw.programs.length > 0 &&
    raw.programs.length <= 3 &&
    raw.programs.every((p) => LEGACY_PROGRAM_IDS.has(p.id));
  if (!raw.programs || raw.programs.length === 0 || isLegacyProgramsOnly) {
    merged.programs = OFFICIAL_ALFURQAAN_PROGRAMS;
  } else {
    merged.programs = raw.programs.map((p) =>
      p.id === 'prog-tajwiida' && p.title === 'TAJWIIDA'
        ? {
            ...p,
            title: 'TAJWIIDA/TALQIINA',
            description: 'Seera qaraatii Qur’aanaa, Talqiina, Makharij fi Ahkaam Tajwiidaa.',
          }
        : p
    );
  }

  const isLegacyBranchesOnly =
    Array.isArray(raw.branches) &&
    raw.branches.length > 0 &&
    raw.branches.every((b) => LEGACY_BRANCH_IDS.has(b.id));
  if (!raw.branches || raw.branches.length === 0 || isLegacyBranchesOnly) {
    merged.branches = DEFAULT_GENERAL_PROFILE.branches;
  }

  const isLegacyTeachersOnly =
    Array.isArray(raw.teachers) &&
    raw.teachers.length > 0 &&
    raw.teachers.length <= 5 &&
    raw.teachers.every((tItem) => LEGACY_TEACHER_IDS.has(tItem.id));
  if (!raw.teachers || raw.teachers.length === 0 || isLegacyTeachersOnly) {
    merged.teachers = OFFICIAL_ALFURQAAN_TEACHERS;
  }
  return merged;
}

function findMatchingOfficialStaff(
  existingStaff: StaffMember[],
  entry: OfficialStaffDirectoryEntry
): StaffMember | undefined {
  const aliasSet = new Set(
    [entry.fullName, ...entry.aliases].map((a) => a.trim().toLowerCase())
  );
  return existingStaff.find(
    (s) =>
      s.id === entry.docId ||
      s.staffCode === entry.staffCode ||
      aliasSet.has((s.fullName || '').trim().toLowerCase())
  );
}

export function countOfficialStaffPendingSync(existingStaff: StaffMember[]): number {
  let pending = 0;
  for (const entry of OFFICIAL_STAFF_DIRECTORY) {
    const match = findMatchingOfficialStaff(existingStaff, entry);
    if (!match) {
      pending += 1;
      continue;
    }
    const needsUpdate =
      match.fullName !== entry.fullName ||
      match.staffCode !== entry.mergedStaffCodes ||
      match.branchCode !== entry.branchCode ||
      match.phone !== entry.phone ||
      match.jobTitle !== entry.jobTitle ||
      match.teachingSubjects !== entry.teachingSubjects ||
      match.levelOrRank !== entry.levelOrRank ||
      match.qualification !== entry.qualification ||
      match.role !== entry.role;
    if (needsUpdate) pending += 1;
  }
  return pending;
}

export async function seedMissingUstaazootaToStaff(
  existingStaff: StaffMember[],
  actorUid: string
): Promise<number> {
  const now = new Date().toISOString();
  const today = todayISOEthiopia();
  let syncedCount = 0;

  for (const entry of OFFICIAL_STAFF_DIRECTORY) {
    const match = findMatchingOfficialStaff(existingStaff, entry);
    if (match) {
      const needsUpdate =
        match.fullName !== entry.fullName ||
        match.staffCode !== entry.mergedStaffCodes ||
        match.branchCode !== entry.branchCode ||
        match.phone !== entry.phone ||
        match.jobTitle !== entry.jobTitle ||
        match.teachingSubjects !== entry.teachingSubjects ||
        match.levelOrRank !== entry.levelOrRank ||
        match.qualification !== entry.qualification ||
        match.role !== entry.role;
      if (!needsUpdate) continue;

      await setDoc(
        doc(db, 'staff', match.id),
        {
          staffCode: entry.mergedStaffCodes,
          mergedStaffCodes: entry.mergedStaffCodes,
          fullName: entry.fullName,
          role: entry.role,
          phone: entry.phone,
          qualification: entry.qualification,
          branchCode: entry.branchCode,
          branchCodes: entry.branchCodes,
          jobTitle: entry.jobTitle,
          teachingSubjects: entry.teachingSubjects,
          levelOrRank: entry.levelOrRank,
          updatedAt: now,
          updatedBy: actorUid,
        },
        { merge: true }
      );
      syncedCount += 1;
      continue;
    }

    await setDoc(
      doc(db, 'staff', entry.docId),
      {
        staffCode: entry.mergedStaffCodes,
        mergedStaffCodes: entry.mergedStaffCodes,
        fullName: entry.fullName,
        role: entry.role,
        phone: entry.phone,
        email: '',
        qualification: entry.qualification,
        employmentStatus: 'active',
        contractType: 'full_time',
        assignedHalaqahIds: [],
        joinDate: today,
        branchCode: entry.branchCode,
        branchCodes: entry.branchCodes,
        jobTitle: entry.jobTitle,
        teachingSubjects: entry.teachingSubjects,
        levelOrRank: entry.levelOrRank,
        assignmentDate: today,
        active: true,
        createdAt: now,
        updatedAt: now,
        updatedBy: actorUid,
      },
      { merge: true }
    );
    syncedCount += 1;
  }

  return syncedCount;
}

export async function seedOfficialBranchesToFirestore(
  existingBranches: BranchDepartment[],
  actorUid: string
): Promise<number> {
  const now = new Date().toISOString();
  const byCode = new Map(
    existingBranches.map((b) => [b.code.trim().toUpperCase(), b])
  );
  let synced = 0;

  for (const damee of OFFICIAL_DAMEE_BARNOOTAA) {
    const existing = byCode.get(damee.code);
    if (
      existing &&
      existing.name === damee.name &&
      existing.status === 'active'
    ) {
      continue;
    }
    const targetId = existing?.id || damee.id;
    await setDoc(
      doc(db, 'branches', targetId),
      {
        code: damee.code,
        name: damee.name,
        programType: damee.deliveryMode,
        semesterOrYear: '2026 / 1447H',
        studentLimit: existing?.studentLimit || 120,
        teacherLimit: existing?.teacherLimit || 15,
        status: 'active',
        notes: damee.locationNote,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        updatedBy: actorUid,
      },
      { merge: true }
    );
    synced += 1;
  }

  return synced;
}

function isOfflineFirestoreError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('failed to get document') ||
    msg.includes('unavailable')
  );
}

export const OPEN_LINK_ACCESS_ROLES = new Set<UserRole>([
  'director',
  'registrar',
  'muallim',
  'examiner',
  'accountant',
  'sponsorship_officer',
  'librarian',
  'guardian',
  'auditor',
  'student',
  'support_operator',
]);

export function resolveOpenLinkRole(intendedRole?: UserRole): UserRole {
  return intendedRole && OPEN_LINK_ACCESS_ROLES.has(intendedRole) ? intendedRole : 'guardian';
}

export async function switchSelfRoleWithLinkAccess(
  uid: string,
  nextRole: UserRole
): Promise<UserRole> {
  const safeRole = resolveOpenLinkRole(nextRole);
  const now = new Date().toISOString();
  await updateDoc(doc(db, 'users', uid), {
    role: safeRole,
    requestedRole: safeRole,
    roleRequestStatus: 'approved',
    roleRequestedAt: now,
    updatedAt: now,
  });
  return safeRole;
}

export async function ensureUserProfile(
  user: User,
  intendedRole?: UserRole
): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  const isBootstrapAdmin =
    (user.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
  const grantedRole: UserRole = isBootstrapAdmin
    ? 'super_admin'
    : resolveOpenLinkRole(intendedRole);
  const now = new Date().toISOString();
  const cleanRequestedRole =
    !isBootstrapAdmin && intendedRole && OPEN_LINK_ACCESS_ROLES.has(intendedRole)
      ? intendedRole
      : undefined;

  const buildProfile = (): UserProfile => ({
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'Markaz User',
    email: user.email || '',
    phone: user.phoneNumber || '',
    role: grantedRole,
    institutionId: 'al-furqaan-chiro',
    assignedHalaqahIds: [],
    linkedStudentIds: [],
    preferredLanguage: 'om',
    active: true,
    roleAssignedByAdmin: false,
    ...(cleanRequestedRole
      ? {
          requestedRole: cleanRequestedRole,
          roleRequestStatus: 'approved' as const,
          roleRequestedAt: now,
        }
      : {
          roleRequestStatus: 'approved' as const,
        }),
    createdAt: now,
    updatedAt: now,
  });

  try {
    let snap = null;
    let lastReadErr: unknown = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt > 0) {
          await ensureFirestoreOnline();
          await new Promise((r) => setTimeout(r, attempt * 450));
        }
        snap = await getDoc(userRef);
        lastReadErr = null;
        break;
      } catch (readErr) {
        lastReadErr = readErr;
        if (!isOfflineFirestoreError(readErr)) {
          throw readErr;
        }
      }
    }

    if (!snap && lastReadErr) {
      try {
        snap = await getDocFromCache(userRef);
      } catch {
        snap = null;
      }
    }

    if (snap && snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (!isBootstrapAdmin && existing.role !== 'super_admin' && existing.roleAssignedByAdmin !== true) {
        if (
          cleanRequestedRole &&
          (existing.role !== cleanRequestedRole || existing.roleRequestStatus === 'pending')
        ) {
          const patch = {
            role: cleanRequestedRole,
            requestedRole: cleanRequestedRole,
            roleRequestStatus: 'approved' as const,
            roleRequestedAt: now,
            updatedAt: now,
          };
          await updateDoc(userRef, patch).catch(() => {});
          return { ...existing, ...patch };
        }
        if (
          !cleanRequestedRole &&
          existing.role === 'guardian' &&
          existing.roleRequestStatus === 'pending' &&
          existing.requestedRole &&
          OPEN_LINK_ACCESS_ROLES.has(existing.requestedRole)
        ) {
          const patch = {
            role: existing.requestedRole,
            roleRequestStatus: 'approved' as const,
            updatedAt: now,
          };
          await updateDoc(userRef, patch).catch(() => {});
          return { ...existing, ...patch };
        }
      }
      return existing;
    }

    if (lastReadErr && isOfflineFirestoreError(lastReadErr)) {
      const profile = buildProfile();
      // Attempt non-blocking queued write if network recovers shortly
      void setDoc(userRef, profile).catch(() => {});
      return profile;
    }

    const profile = buildProfile();
    await setDoc(userRef, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function getNextSequentialCode(
  counterKey: 'students' | 'receipts' | 'certificates' | 'invoices' | 'assets' | 'staff' | 'teacherEvaluations',
  prefix: 'AFQ' | 'AFQ-RCP' | 'AFQ-CERT' | 'AFQ-AST' | 'STF' | 'AFQ-EVL',
  batchOrYear?: string
): Promise<string> {
  const counterRef = doc(db, 'counters', counterKey);
  try {
    const seq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const current = snap.exists() ? Number(snap.data().seq || 0) : 0;
      const next = current + 1;
      tx.set(counterRef, { seq: next, updatedAt: new Date().toISOString() }, { merge: true });
      return next;
    });
    return formatSequentialCode(prefix, seq, batchOrYear);
  } catch {
    const fallbackSeq = Math.floor((Date.now() % 899999) + 100000);
    return formatSequentialCode(prefix, fallbackSeq, batchOrYear);
  }
}

export function generatePublicAdmissionRef(): string {
  const year = new Date().getFullYear();
  const suffix = String(Math.floor(100000 + Math.random() * 899999));
  return `AFQ-ADM-${year}-${suffix}`;
}

export function generateVerificationToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(20);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = 'AFQV';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export async function logAuditEvent(params: {
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  reason?: string;
}): Promise<void> {
  const currentUser = firebaseAuth.currentUser;
  if (!currentUser) return;
  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorUid: currentUser.uid,
      actorEmail: currentUser.email || '',
      actorRole: params.actorRole,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      summary: params.summary.slice(0, 480),
      reason: (params.reason || '').slice(0, 280),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function updateInstitutionSettings(
  settings: Partial<InstitutionSettings>,
  actorUid: string
): Promise<void> {
  const ref = doc(db, 'settings', 'institution');
  try {
    await setDoc(
      ref,
      {
        ...settings,
        updatedAt: new Date().toISOString(),
        updatedBy: actorUid,
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/institution');
  }
}

export async function updateGeneralProfile(
  profile: Partial<GeneralProfileData>,
  actorUid: string
): Promise<void> {
  const ref = doc(db, 'portalContent', 'generalProfile');
  try {
    await setDoc(
      ref,
      {
        ...profile,
        updatedAt: new Date().toISOString(),
        updatedBy: actorUid,
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'portalContent/generalProfile');
  }
}

export async function initializeStarterMarkazWorkspace(
  actor: UserProfile
): Promise<void> {
  const now = new Date().toISOString();
  const today = todayISOEthiopia();

  try {
    await setDoc(
      doc(db, 'settings', 'institution'),
      {
        ...DEFAULT_INSTITUTION_SETTINGS,
        updatedAt: now,
        updatedBy: actor.uid,
      },
      { merge: true }
    );

    await setDoc(doc(db, 'test', 'connection'), {
      status: 'connected',
      checkedAt: now,
    });

    const halaqahs = [
      {
        id: 'hlq-abu-bakr',
        name: 'Halaqah Abu Bakr As-Siddiiq',
        level: 'Hifz Intensive (Juz 1–30)',
        track: 'full_hifz',
        muallimId: actor.uid,
        muallimName: 'Ustaaz Abdulkarim Ahmad',
        schedule: 'Sabtii – Kamisa (05:30 – 08:30 & 16:00 – 18:00)',
        shift: 'morning',
        classroom: 'Masjid Hall A1',
        capacity: 25,
        active: true,
        createdAt: now,
      },
      {
        id: 'hlq-khadija',
        name: 'Halaqah Ummul Mu’miniin Khadiijah',
        level: 'Naaziraa & Tajwiid Foundation',
        track: 'nazirah_tajweed',
        muallimId: actor.uid,
        muallimName: 'Ustaaza Faaxumaa Jamaal',
        schedule: 'Wiixata – Jimaata (14:00 – 17:00)',
        shift: 'afternoon',
        classroom: 'Wing B – Room 2',
        capacity: 24,
        active: true,
        createdAt: now,
      },
    ];
    for (const h of halaqahs) {
      await setDoc(doc(db, 'halaqahs', h.id), h, { merge: true });
    }

    await setDoc(
      doc(db, 'feePlans', 'plan-full-hifz'),
      {
        name: 'Full Hifz Monthly Tuition',
        track: 'full_hifz',
        amountETB: 750,
        frequency: 'monthly',
        effectiveFrom: today,
        active: true,
      },
      { merge: true }
    );

    await setDoc(
      doc(db, 'feePlans', 'plan-nazirah'),
      {
        name: 'Nazirah & Tajweed Monthly Tuition',
        track: 'nazirah_tajweed',
        amountETB: 500,
        frequency: 'monthly',
        effectiveFrom: today,
        active: true,
      },
      { merge: true }
    );

    await setDoc(
      doc(db, 'campaigns', 'camp-ramadan-sponsorship'),
      {
        title: 'Al-Furqaan Orphan & Hifz Sponsorship Endowment',
        description:
          'Supporting orphaned and deserving Huffaz students in Chiro with monthly sponsorship, Mushafs, and boarding care.',
        targetETB: 500000,
        pledgedETB: 0,
        raisedETB: 0,
        startDate: today,
        status: 'active',
        createdAt: now,
      },
      { merge: true }
    );

    await logAuditEvent({
      actorRole: actor.role,
      action: 'INITIALIZE_WORKSPACE',
      entity: 'settings',
      entityId: 'institution',
      summary: 'Initialized Markaz institution settings, starter halaqahs, fee plans, and endowment campaign.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'workspace_init');
  }
}

export async function updateUserLanguagePreference(
  uid: string,
  lang: MarkazLanguage
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredLanguage: lang,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-blocking UI preference update
  }
}

export function escapeCsvCell(val: string | number | null | undefined): string {
  const raw = String(val ?? '');
  const formulaNeutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaNeutralized)) {
    return `"${formulaNeutralized.replace(/"/g, '""')}"`;
  }
  return formulaNeutralized;
}

export function buildCsvString(
  columns: string[],
  rows: (string | number | null | undefined)[][]
): string {
  return [
    columns.map((c) => escapeCsvCell(c)).join(','),
    ...rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(',')),
  ].join('\n');
}

export function downloadCsvClient(
  filename: string,
  columns: string[],
  rows: (string | number | null | undefined)[][]
): void {
  const csv = buildCsvString(columns, rows);
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const MAX_FIRESTORE_PHOTO_CHARS = 760_000;
export const TARGET_PROFILE_A4_PHOTO_CHARS = 720_000;

export function estimateDataUrlKB(dataUrl: string): number {
  if (!dataUrl) return 0;
  return Math.max(1, Math.round(dataUrl.length / 1024));
}

/**
 * Optimizes an uploaded teacher or student profile photo for A4 (210x297) portrait display
 * while preserving the highest resolution & JPEG quality that fits safely inside Firestore's
 * 1 MiB document limit (up to ~720 KB data URL / 760,000 char schema ceiling).
 */
export async function compressProfileA4PhotoToDataUrl(
  file: File,
  maxAllowedChars = TARGET_PROFILE_A4_PHOTO_CHARS
): Promise<{ dataUrl: string; width: number; height: number; sizeKB: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WEBP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image file.'));
      el.src = objectUrl;
    });

    const maxEdgeCandidates = [1754, 1500, 1280, 1080, 900, 720, 560];
    const qualityCandidates = [0.92, 0.85, 0.78, 0.7, 0.6, 0.5, 0.4];

    for (const maxEdge of maxEdgeCandidates) {
      const ratio = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * ratio));
      const height = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas 2D context is unavailable.');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualityCandidates) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= maxAllowedChars) {
          return {
            dataUrl,
            width,
            height,
            sizeKB: estimateDataUrlKB(dataUrl),
          };
        }
      }
    }

    throw new Error('Photo could not be adjusted under the maximum 760 KB Firestore limit.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageToDataUrl(file: File, maxDim = 220): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WEBP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image file.'));
      el.src = objectUrl;
    });
    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.78);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressDocumentImageToA4DataUrl(
  file: File,
  maxDim = 1120
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WEBP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load A4 document image file.'));
      el.src = objectUrl;
    });
    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (dataUrl.length > 620000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.62);
    }
    if (dataUrl.length > 680000) {
      throw new Error('A4 document image is still too large after compression. Please use a clearer/smaller scan.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function readSmallFileAsDataUrl(
  file: File,
  maxBytes = 460_000
): Promise<string> {
  if (file.size > maxBytes) {
    throw new Error(
      `Direct Firestore file upload supports up to ${Math.round(maxBytes / 1000)} KB. For larger PPT/Word/PDF/Book files, paste a Google Drive / cloud share link below.`
    );
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function parseExportError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string' && body.error.trim()) {
      return body.error;
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return fallback;
}

async function buildAuthorizedJsonHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = await firebaseAuth.currentUser?.getIdToken().catch(() => '');
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function downloadServerPdf(params: {
  title: string;
  subtitle?: string;
  language?: MarkazLanguage;
  narrativeText?: string;
  kpis?: Array<{ label: string; value: string }>;
  columns: string[];
  rows: (string | number)[][];
  filename?: string;
}): Promise<void> {
  const headers = await buildAuthorizedJsonHeaders();
  const res = await fetch('/api/v1/exports/pdf', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await parseExportError(res, 'Failed to generate PDF'));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename || 'alfurqaan-report.pdf';
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadServerPptx(params: {
  title: string;
  subtitle?: string;
  language?: MarkazLanguage;
  narrativeText?: string;
  kpis?: Array<{ label: string; value: string }>;
  columns: string[];
  rows: (string | number)[][];
  filename?: string;
}): Promise<void> {
  const headers = await buildAuthorizedJsonHeaders();
  const res = await fetch('/api/v1/exports/pptx', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await parseExportError(res, 'Failed to generate PowerPoint (.pptx)'));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename || 'alfurqaan-report.pptx';
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadServerXlsx(params: {
  sheetName: string;
  columns: string[];
  rows: (string | number)[][];
  filename?: string;
}): Promise<void> {
  const headers = await buildAuthorizedJsonHeaders();
  const res = await fetch('/api/v1/exports/xlsx', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await parseExportError(res, 'Failed to generate XLSX'));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename || 'alfurqaan-report.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}

export async function fetchLiveAppBundleManifest(): Promise<{
  revisionFingerprint: string;
  generatedAt: string;
  latestSourceModifiedAt: string;
  fileCount: number;
  totalBytes: number;
  appName: string;
  version: string;
  collections: string[];
  topFiles: Array<{ path: string; bytes: number; modifiedAt: string }>;
}> {
  const headers = await buildAuthorizedJsonHeaders();
  const res = await fetch('/api/v1/exports/app-bundle?kind=manifest', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await parseExportError(res, 'Failed to read live workspace manifest'));
  }
  return (await res.json()) as {
    revisionFingerprint: string;
    generatedAt: string;
    latestSourceModifiedAt: string;
    fileCount: number;
    totalBytes: number;
    appName: string;
    version: string;
    collections: string[];
    topFiles: Array<{ path: string; bytes: number; modifiedAt: string }>;
  };
}

export async function downloadLiveServerAppBundle(
  kind: 'code' | 'docs' | 'html',
  fallbackFilename: string
): Promise<string> {
  const headers = await buildAuthorizedJsonHeaders();
  const res = await fetch(`/api/v1/exports/app-bundle?kind=${encodeURIComponent(kind)}`, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await parseExportError(res, `Failed to export live ${kind} bundle`));
  }
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  const resolvedName = match?.[1] || fallbackFilename;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = resolvedName;
  a.click();
  URL.revokeObjectURL(url);
  return resolvedName;
}


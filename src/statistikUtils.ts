import { auth } from './firebase';
import {
  Church,
  ChurchOfficial,
  Family,
  MaritalStatus,
  Member,
  MemberCategory,
  OfficialRole,
  OfficialServiceStatus,
} from './types';

export const DEFAULT_RETIREMENT_AGE = 65;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function normalizeDigits(val: string | undefined | null, maxLen = 16): string {
  if (!val) return '';
  return String(val).replace(/[^0-9]/g, '').slice(0, maxLen);
}

export function normalizeDateInput(val: string | undefined | null): string {
  if (!val) return '';
  const trimmed = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Indonesian month names e.g. "12 Januari 1985"
  const months: Record<string, string> = {
    januari: '01', jan: '01',
    februari: '02', feb: '02',
    maret: '03', mar: '03',
    april: '04', apr: '04',
    mei: '05', may: '05',
    juni: '06', jun: '06',
    juli: '07', jul: '07',
    agustus: '08', agu: '08', agt: '08', aug: '08',
    september: '09', sep: '09', sept: '09',
    oktober: '10', okt: '10', oct: '10',
    november: '11', nov: '11',
    desember: '12', des: '12', dec: '12',
  };
  const indo = trimmed.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (indo && months[indo[2]]) {
    return `${indo[3]}-${months[indo[2]]}-${indo[1].padStart(2, '0')}`;
  }
  return '';
}

export function formatTanggalID(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const parsed = new Date(dateStr + (dateStr.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function calculateAge(birthDate?: string | null, refDate = new Date()): number | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const dob = new Date(y, m - 1, d);
  if (Number.isNaN(dob.getTime())) return null;
  let age = refDate.getFullYear() - dob.getFullYear();
  const monthDiff = refDate.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && refDate.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age >= 0 && age < 130 ? age : null;
}

export function suggestCategory(
  birthDate: string | undefined | null,
  gender: 'Laki-laki' | 'Perempuan',
  maritalStatus: MaritalStatus | string
): MemberCategory {
  const age = calculateAge(birthDate);
  if (age !== null) {
    if (age <= 12) return 'ASM';
    if (age >= 60) return 'Lansia';
    if (maritalStatus === 'Kawin' || maritalStatus === 'Cerai Hidup' || maritalStatus === 'Cerai Mati' || age >= 30) {
      return gender === 'Perempuan' ? 'Ibu' : 'Bapak';
    }
    return 'Pemuda';
  }
  if (maritalStatus === 'Kawin' || maritalStatus === 'Cerai Hidup' || maritalStatus === 'Cerai Mati') {
    return gender === 'Perempuan' ? 'Ibu' : 'Bapak';
  }
  return 'Pemuda';
}

export function calculateRetirementDate(
  birthDate?: string | null,
  retirementAge = DEFAULT_RETIREMENT_AGE
): string {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return '';
  const [y, m, d] = birthDate.split('-').map(Number);
  const targetYear = y + (Number.isFinite(retirementAge) && retirementAge > 0 ? Math.floor(retirementAge) : DEFAULT_RETIREMENT_AGE);
  // Handle Feb 29 safely
  const testDate = new Date(targetYear, m - 1, d);
  const safeMonth = testDate.getMonth() === m - 1 ? m : m;
  const safeDay = testDate.getMonth() === m - 1 ? d : 28;
  return `${targetYear}-${String(safeMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export interface RetirementInfo {
  age: number | null;
  yearsLeft: number | null;
  monthsLeft: number | null;
  totalDaysLeft: number | null;
  statusKey: 'retired' | 'urgent' | 'approaching' | 'active' | 'inactive';
  label: string;
  countdownText: string;
  badgeClass: string;
}

export function getRetirementInfo(
  official: Pick<ChurchOfficial, 'tanggalLahir' | 'tanggalPensiun' | 'usiaPensiun' | 'statusPelayanan'>,
  refDate = new Date()
): RetirementInfo {
  const age = calculateAge(official.tanggalLahir, refDate);

  if (official.statusPelayanan === 'Mutasi' || official.statusPelayanan === 'Meninggal') {
    return {
      age,
      yearsLeft: null,
      monthsLeft: null,
      totalDaysLeft: null,
      statusKey: 'inactive',
      label: official.statusPelayanan,
      countdownText: '-',
      badgeClass: 'text-slate-600 bg-slate-100 border-slate-200',
    };
  }

  if (official.statusPelayanan === 'Pensiun' || official.statusPelayanan === 'Emeritus') {
    return {
      age,
      yearsLeft: 0,
      monthsLeft: 0,
      totalDaysLeft: 0,
      statusKey: 'retired',
      label: official.statusPelayanan,
      countdownText: 'Selesai masa tugas',
      badgeClass: 'text-slate-700 bg-slate-100 border-slate-300',
    };
  }

  const targetStr = official.tanggalPensiun || calculateRetirementDate(official.tanggalLahir, official.usiaPensiun || DEFAULT_RETIREMENT_AGE);
  if (!targetStr || !/^\d{4}-\d{2}-\d{2}$/.test(targetStr)) {
    return {
      age,
      yearsLeft: null,
      monthsLeft: null,
      totalDaysLeft: null,
      statusKey: 'active',
      label: 'Aktif (tgl belum lengkap)',
      countdownText: '-',
      badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    };
  }

  const [ty, tm, td] = targetStr.split('-').map(Number);
  const target = new Date(ty, tm - 1, td);
  const today = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const diffMs = target.getTime() - today.getTime();
  const totalDaysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (totalDaysLeft <= 0) {
    const overdueDays = Math.abs(totalDaysLeft);
    const overdueYears = Math.floor(overdueDays / 365);
    return {
      age,
      yearsLeft: 0,
      monthsLeft: 0,
      totalDaysLeft,
      statusKey: 'retired',
      label: 'Sudah Masuk Pensiun',
      countdownText: overdueYears > 0 ? `Lewat ${overdueYears} thn` : `Lewat ${overdueDays} hari`,
      badgeClass: 'text-red-700 bg-red-50 border-red-200',
    };
  }

  const yearsLeft = Math.floor(totalDaysLeft / 365);
  const remainingAfterYears = totalDaysLeft - yearsLeft * 365;
  const monthsLeft = Math.floor(remainingAfterYears / 30);

  let countdownText = '';
  if (yearsLeft > 0) {
    countdownText = monthsLeft > 0 ? `${yearsLeft} thn ${monthsLeft} bln lagi` : `${yearsLeft} thn lagi`;
  } else if (monthsLeft > 0) {
    countdownText = `${monthsLeft} bln lagi`;
  } else {
    countdownText = `${totalDaysLeft} hari lagi`;
  }

  if (totalDaysLeft <= 365) {
    return {
      age,
      yearsLeft,
      monthsLeft,
      totalDaysLeft,
      statusKey: 'urgent',
      label: 'Segera Pensiun (< 1 thn)',
      countdownText,
      badgeClass: 'text-red-700 bg-red-50 border-red-200',
    };
  }

  if (totalDaysLeft <= 365 * 3) {
    return {
      age,
      yearsLeft,
      monthsLeft,
      totalDaysLeft,
      statusKey: 'approaching',
      label: 'Mendekati Pensiun (1–3 thn)',
      countdownText,
      badgeClass: 'text-amber-800 bg-amber-50 border-amber-200',
    };
  }

  return {
    age,
    yearsLeft,
    monthsLeft,
    totalDaysLeft,
    statusKey: 'active',
    label: 'Aktif',
    countdownText,
    badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  };
}

export async function compressImageForScan(
  file: File,
  maxDim = 1800,
  quality = 0.85
): Promise<{ base64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; previewUrl: string }> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Format file harus berupa JPG, PNG, atau WebP.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file maksimal 15 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar untuk diproses.'));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const base64Only = dataUrl.split(',')[1] || '';
    return {
      base64: base64Only,
      mimeType: (file.type as 'image/jpeg' | 'image/png' | 'image/webp') || 'image/jpeg',
      previewUrl: dataUrl,
    };
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = compressedUrl.split(',')[1] || '';
  return {
    base64,
    mimeType: 'image/jpeg',
    previewUrl: compressedUrl,
  };
}

export function getRealChurches(churches: Church[]): Church[] {
  return churches.filter(
    (c) =>
      c.type !== 'resort' &&
      c.type !== 'perorangan' &&
      c.type !== 'agg-perorangan' &&
      !c.isSynthesized &&
      !c.isVirtual
  );
}

export function buildStatistikUrl(churchId?: string): string {
  const origin = window.location.origin;
  if (churchId) {
    return `${origin}/?form=statistik&gereja=${encodeURIComponent(churchId)}`;
  }
  return `${origin}/?form=statistik`;
}

export function formatWaNumber(raw?: string): string {
  if (!raw) return '';
  let num = raw.replace(/[^0-9]/g, '');
  if (!num) return '';
  if (num.startsWith('0')) num = '62' + num.slice(1);
  return num;
}

export const MEMBER_CATEGORIES: MemberCategory[] = ['ASM', 'Pemuda', 'Bapak', 'Ibu', 'Lansia'];
export const OFFICIAL_ROLES: OfficialRole[] = ['Pendeta', 'Penatua', 'Evangelist', 'Diakonia', 'Bibelvrouw'];
export const OFFICIAL_STATUSES: OfficialServiceStatus[] = ['Aktif', 'Pensiun', 'Emeritus', 'Mutasi', 'Meninggal'];
export const EDUCATION_OPTIONS = [
  'Tidak/Belum Sekolah',
  'SD',
  'SMP',
  'SMA/SMK',
  'D1/D2/D3',
  'S1/D4',
  'S2',
  'S3',
];

function triggerBlobDownload(content: string, filename: string, mime: string) {
  const blob = new Blob(['\ufeff', content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportStatistikFile(params: {
  format: 'excel' | 'word' | 'print';
  reportType: 'rekap_gereja' | 'anggota' | 'kk' | 'pensiun';
  title: string;
  filterSummary: string;
  churches: Church[];
  families: Family[];
  members: Member[];
  officials: ChurchOfficial[];
}) {
  const { format, reportType, title, filterSummary, churches, families, members, officials } = params;
  const dateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const churchMap = new Map(churches.map((c) => [c.id, c]));
  const familyMap = new Map(families.map((f) => [f.id, f]));

  let heading = 'REKAPITULASI STATISTIK JEMAAT';
  let tableHtml = '';

  if (reportType === 'rekap_gereja') {
    heading = 'REKAPITULASI STATISTIK PER GEREJA / JEMAAT';
    tableHtml = `
      <thead>
        <tr>
          <th>NO</th><th>NAMA GEREJA</th><th>RESORT</th><th>WILAYAH</th>
          <th>KK</th><th>JIWA</th><th>L</th><th>P</th>
          <th>ASM</th><th>PEMUDA</th><th>BAPAK</th><th>IBU</th><th>LANSIA</th>
          <th>BAPTIS</th><th>SIDI</th><th>PENDETA</th><th>PENATUA</th>
        </tr>
      </thead>
      <tbody>
        ${churches
          .map((c, idx) => {
            const cFam = families.filter((f) => f.gerejaId === c.id);
            const cMem = members.filter((m) => m.gerejaId === c.id && m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah');
            const cOff = officials.filter((o) => o.gerejaId === c.id && o.statusPelayanan === 'Aktif');
            const male = cMem.filter((m) => m.jenisKelamin === 'Laki-laki').length;
            const female = cMem.filter((m) => m.jenisKelamin === 'Perempuan').length;
            const asm = cMem.filter((m) => m.kategori === 'ASM').length;
            const pemuda = cMem.filter((m) => m.kategori === 'Pemuda').length;
            const bapak = cMem.filter((m) => m.kategori === 'Bapak').length;
            const ibu = cMem.filter((m) => m.kategori === 'Ibu').length;
            const lansia = cMem.filter((m) => m.kategori === 'Lansia').length;
            const baptis = cMem.filter((m) => m.statusBaptis === 'Sudah').length;
            const sidi = cMem.filter((m) => m.statusSidi === 'Sudah').length;
            const pdt = cOff.filter((o) => o.jabatan === 'Pendeta').length;
            const pnt = cOff.filter((o) => o.jabatan === 'Penatua').length;
            return `<tr>
              <td class="c">${idx + 1}</td><td>${escapeHtml(c.nama)}</td><td>${escapeHtml(c.resort)}</td><td>${escapeHtml(c.wilayah)}</td>
              <td class="r">${cFam.length}</td><td class="r"><b>${cMem.length}</b></td><td class="r">${male}</td><td class="r">${female}</td>
              <td class="r">${asm}</td><td class="r">${pemuda}</td><td class="r">${bapak}</td><td class="r">${ibu}</td><td class="r">${lansia}</td>
              <td class="r">${baptis}</td><td class="r">${sidi}</td><td class="r">${pdt}</td><td class="r">${pnt}</td>
            </tr>`;
          })
          .join('')}
        <tr class="total">
          <td colspan="4" class="c"><b>TOTAL KESELURUHAN</b></td>
          <td class="r">${families.length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.jenisKelamin === 'Laki-laki').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.jenisKelamin === 'Perempuan').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.kategori === 'ASM').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.kategori === 'Pemuda').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.kategori === 'Bapak').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.kategori === 'Ibu').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.kategori === 'Lansia').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.statusBaptis === 'Sudah').length}</td>
          <td class="r">${members.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah' && m.statusSidi === 'Sudah').length}</td>
          <td class="r">${officials.filter((o) => o.statusPelayanan === 'Aktif' && o.jabatan === 'Pendeta').length}</td>
          <td class="r">${officials.filter((o) => o.statusPelayanan === 'Aktif' && o.jabatan === 'Penatua').length}</td>
        </tr>
      </tbody>
    `;
  } else if (reportType === 'anggota') {
    heading = 'DAFTAR ANGGOTA JEMAAT';
    tableHtml = `
      <thead>
        <tr>
          <th>NO</th><th>NAMA LENGKAP</th><th>NIK</th><th>NO. KK</th><th>GEREJA</th><th>L/P</th>
          <th>TTL</th><th>USIA</th><th>KATEGORI</th><th>BAPTIS</th><th>SIDI</th>
          <th>PERNIKAHAN</th><th>PENDIDIKAN</th><th>PEKERJAAN</th><th>KEAKTIFAN</th><th>MUTASI</th>
        </tr>
      </thead>
      <tbody>
        ${members
          .map((m, idx) => {
            const c = churchMap.get(m.gerejaId);
            const f = m.familyId ? familyMap.get(m.familyId) : undefined;
            const age = calculateAge(m.tanggalLahir);
            return `<tr>
              <td class="c">${idx + 1}</td>
              <td>${escapeHtml(m.namaLengkap)}</td>
              <td class="txt">${escapeHtml(m.nik || '-')}</td>
              <td class="txt">${escapeHtml(f?.noKK || '-')}</td>
              <td>${escapeHtml(c?.nama || '-')}</td>
              <td class="c">${m.jenisKelamin === 'Perempuan' ? 'P' : 'L'}</td>
              <td>${escapeHtml([m.tempatLahir, formatTanggalID(m.tanggalLahir)].filter(Boolean).join(', '))}</td>
              <td class="r">${age ?? '-'}</td>
              <td class="c">${escapeHtml(m.kategori)}</td>
              <td class="c">${escapeHtml(m.statusBaptis)}</td>
              <td class="c">${escapeHtml(m.statusSidi)}</td>
              <td>${escapeHtml(m.statusPerkawinan)}</td>
              <td>${escapeHtml(m.pendidikan || '-')}</td>
              <td>${escapeHtml(m.pekerjaan || '-')}</td>
              <td class="c">${escapeHtml(m.statusKeaktifan)}</td>
              <td class="c">${escapeHtml(m.statusMutasi)}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    `;
  } else if (reportType === 'kk') {
    heading = 'DAFTAR KARTU KELUARGA (KK) JEMAAT';
    tableHtml = `
      <thead>
        <tr>
          <th>NO</th><th>NO. KK</th><th>KEPALA KELUARGA</th><th>GEREJA</th><th>RESORT</th>
          <th>ALAMAT LENGKAP</th><th>JML ANGGOTA</th><th>SUMBER</th>
        </tr>
      </thead>
      <tbody>
        ${families
          .map((f, idx) => {
            const c = churchMap.get(f.gerejaId);
            const count = members.filter((m) => m.familyId === f.id).length;
            const fullAddr = [f.alamat, f.rtRw ? `RT/RW ${f.rtRw}` : '', f.kelurahan, f.kecamatan, f.kabupaten, f.provinsi]
              .filter(Boolean)
              .join(', ');
            return `<tr>
              <td class="c">${idx + 1}</td>
              <td class="txt">${escapeHtml(f.noKK || '-')}</td>
              <td><b>${escapeHtml(f.kepalaKeluarga)}</b></td>
              <td>${escapeHtml(c?.nama || '-')}</td>
              <td>${escapeHtml(c?.resort || '-')}</td>
              <td>${escapeHtml(fullAddr || '-')}</td>
              <td class="r">${count}</td>
              <td class="c">${f.source === 'public_form' ? 'Link Jemaat' : 'Admin Pusat'}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    `;
  } else {
    heading = 'DAFTAR PENDETA & PENATUA SERTA JADWAL PENSIUN (USIA 65 TAHUN)';
    tableHtml = `
      <thead>
        <tr>
          <th>NO</th><th>NAMA LENGKAP & GELAR</th><th>JABATAN</th><th>GEREJA</th><th>RESORT</th>
          <th>TGL LAHIR</th><th>USIA</th><th>TGL TAHBISAN</th><th>USIA PENSIUN</th>
          <th>TGL PENSIUN</th><th>SISA WAKTU</th><th>STATUS</th><th>NO. HP</th>
        </tr>
      </thead>
      <tbody>
        ${officials
          .map((o, idx) => {
            const c = churchMap.get(o.gerejaId);
            const info = getRetirementInfo(o);
            return `<tr>
              <td class="c">${idx + 1}</td>
              <td><b>${escapeHtml([o.namaLengkap, o.gelar].filter(Boolean).join(', '))}</b></td>
              <td class="c">${escapeHtml(o.jabatan)}</td>
              <td>${escapeHtml(c?.nama || '-')}</td>
              <td>${escapeHtml(c?.resort || '-')}</td>
              <td class="c">${escapeHtml(formatTanggalID(o.tanggalLahir))}</td>
              <td class="r">${info.age ?? '-'}</td>
              <td class="c">${escapeHtml(formatTanggalID(o.tanggalTahbisan))}</td>
              <td class="c">${o.usiaPensiun || DEFAULT_RETIREMENT_AGE} thn</td>
              <td class="c"><b>${escapeHtml(formatTanggalID(o.tanggalPensiun))}</b></td>
              <td>${escapeHtml(info.countdownText)}</td>
              <td class="c">${escapeHtml(info.label)}</td>
              <td class="txt">${escapeHtml(o.noHp || '-')}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    `;
  }

  const docHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(heading)}</title>
      <style>
        @page { size: landscape; margin: 1cm; }
        body { font-family: Arial, sans-serif; color: #0f172a; font-size: 9pt; }
        .hdr { text-align: center; margin-bottom: 12px; border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
        .hdr h2 { margin: 0; font-size: 13pt; }
        .hdr h3 { margin: 4px 0 2px; font-size: 11pt; }
        .meta { font-size: 8.5pt; color: #475569; margin-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; font-size: 8pt; }
        th { background: #1e293b; color: #ffffff; border: 1px solid #0f172a; padding: 5px 4px; text-align: center; }
        td { border: 1px solid #94a3b8; padding: 4px; vertical-align: top; }
        .c { text-align: center; }
        .r { text-align: right; }
        .txt { mso-number-format: "\\@"; }
        .total td { background: #e2e8f0; font-weight: bold; border-top: 2px solid #0f172a; }
      </style>
    </head>
    <body>
      <div class="hdr">
        <h2>${escapeHtml(title.toUpperCase())}</h2>
        <h3>${escapeHtml(heading)}</h3>
      </div>
      <div class="meta"><b>Filter:</b> ${escapeHtml(filterSummary)} | <b>Tanggal Cetak/Unduh:</b> ${escapeHtml(dateStr)}</div>
      <table>${tableHtml}</table>
    </body>
    </html>
  `;

  if (format === 'print') {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const idoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (idoc) {
      idoc.open();
      idoc.write(docHtml);
      idoc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1500);
      }, 300);
    }
    return;
  }

  const ext = format === 'excel' ? 'xls' : 'doc';
  const mime = format === 'excel' ? 'application/vnd.ms-excel' : 'application/msword';
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(docHtml, `GKLI_${reportType}_${stamp}.${ext}`, mime);
}

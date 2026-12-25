export interface Church {
  id: string;
  nama: string;
  resort: string;
  wilayah: string;
  wa: string;
  waPendeta?: string;
  jenisKelamin?: 'Laki-laki' | 'Perempuan';
  order?: number;
  type?: 'jemaat' | 'resort' | 'perorangan' | 'agg-perorangan'; // Tambahkan tipe untuk membedakan Jemaat, Resort, dan Perorangan
  isSynthesized?: boolean;
  isVirtual?: boolean;
}

export interface Payment {
  id: string;
  gerejaId: string;
  kategori: 'laporan' | 'pelean' | 'alaman';
  periode: string;
  details: Record<string, number>;
  jumlah: number;
  tanggal: string;
  receiptSent?: boolean;
  receiptSentAt?: string;
  nomorSurat?: number;
  nomorSuratVersion?: number;
  buktiTransfer?: string;
  buktiTransferBase64?: string;
}

export interface User {
  username: string;
  password: string;
  role: 'superadmin' | 'staff';
}

export interface AppSettings {
  title: string;
  logoUrl: string;
  menuMasterData: string;
  menuGereja: string;
  menuPeriode: string;
  menuPembayaran: string;
  menuLaporan: string;
  menuPelean: string;
  menuAlaman: string;
  menuRekapJudul: string;
  menuRekapMenu: string;
  menuDownloadMenu: string;
  googleSheetUrl: string;
  googleSpreadsheetId?: string;
  watzapApiKey?: string;
  watzapSender?: string;
  watzapGroupId?: string;
  geminiApiKey?: string;
  theme?: 'default' | 'ocean' | 'nature' | 'monochrome';
  periodeList?: string[];
  periodeAktif?: string;
  templates?: {
    kopSurat?: string;
    stempelTerimaKasih?: string;
    stempelTunggakan?: string;
    suratTerimaKasih?: string;
    suratTunggakan?: string;
  };
}

export interface Distribution {
  id: string;
  gerejaId: string;
  periode: string;
  details: Record<string, number>;
  tanggal: string;
}

export type MemberCategory = 'ASM' | 'Pemuda' | 'Bapak' | 'Ibu' | 'Lansia';
export type OfficialRole = 'Pendeta' | 'Penatua' | 'Evangelist' | 'Diakonia' | 'Bibelvrouw';
export type ActiveStatus = 'Aktif' | 'Tidak Aktif' | 'Pindah' | 'Meninggal';
export type MutationStatus = 'Tetap' | 'Masuk' | 'Keluar' | 'Meninggal';
export type BaptisSidiStatus = 'Sudah' | 'Belum';
export type MaritalStatus = 'Belum Kawin' | 'Kawin' | 'Cerai Hidup' | 'Cerai Mati';
export type OfficialServiceStatus = 'Aktif' | 'Pensiun' | 'Emeritus' | 'Mutasi' | 'Meninggal';

export interface Family {
  id: string;
  gerejaId: string;
  noKK: string;
  kepalaKeluarga: string;
  alamat: string;
  rtRw?: string;
  kelurahan?: string;
  kecamatan?: string;
  kabupaten?: string;
  provinsi?: string;
  kodePos?: string;
  source: 'admin' | 'public_form';
  createdAt?: any;
  updatedAt?: any;
}

export interface Member {
  id: string;
  gerejaId: string;
  familyId?: string;
  nik: string;
  namaLengkap: string;
  jenisKelamin: 'Laki-laki' | 'Perempuan';
  tempatLahir?: string;
  tanggalLahir?: string; // YYYY-MM-DD
  hubunganKeluarga?: string;
  agama?: string;
  statusPerkawinan: MaritalStatus;
  pendidikan?: string;
  pekerjaan?: string;
  statusBaptis: BaptisSidiStatus;
  tanggalBaptis?: string;
  statusSidi: BaptisSidiStatus;
  tanggalSidi?: string;
  kategori: MemberCategory;
  statusKeaktifan: ActiveStatus;
  statusMutasi: MutationStatus;
  tanggalMutasi?: string;
  catatanMutasi?: string;
  alamat?: string;
  noHp?: string;
  source: 'admin' | 'public_form';
  createdAt?: any;
  updatedAt?: any;
}

export interface ChurchOfficial {
  id: string;
  gerejaId: string;
  memberId?: string;
  jabatan: OfficialRole;
  namaLengkap: string;
  gelar?: string;
  jenisKelamin: 'Laki-laki' | 'Perempuan';
  tempatLahir?: string;
  tanggalLahir: string; // YYYY-MM-DD
  tanggalTahbisan?: string; // YYYY-MM-DD
  usiaPensiun: number; // default 65
  tanggalPensiun: string; // YYYY-MM-DD (auto-calculated, editable override)
  pensiunManualOverride?: boolean;
  statusPelayanan: OfficialServiceStatus;
  noHp?: string;
  alamat?: string;
  catatan?: string;
  source: 'admin' | 'public_form';
  createdAt?: any;
  updatedAt?: any;
}

export interface ScannedMemberDraft {
  nik: string;
  namaLengkap: string;
  jenisKelamin: 'Laki-laki' | 'Perempuan';
  tempatLahir: string;
  tanggalLahir: string;
  hubunganKeluarga: string;
  agama: string;
  statusPerkawinan: MaritalStatus;
  pendidikan: string;
  pekerjaan: string;
  statusBaptis: BaptisSidiStatus;
  tanggalBaptis: string;
  statusSidi: BaptisSidiStatus;
  tanggalSidi: string;
  kategori: MemberCategory;
  statusKeaktifan: ActiveStatus;
  statusMutasi: MutationStatus;
  tanggalMutasi: string;
  catatanMutasi: string;
  alamat: string;
  noHp: string;
}

export interface ScannedDocumentResult {
  docType: 'kk' | 'ktp';
  family: {
    noKK: string;
    kepalaKeluarga: string;
    alamat: string;
    rtRw: string;
    kelurahan: string;
    kecamatan: string;
    kabupaten: string;
    provinsi: string;
    kodePos: string;
  };
  members: ScannedMemberDraft[];
  confidenceNote?: string;
}

export type TabType = 'dashboard' | 'gereja' | 'periode' | 'laporan' | 'pelean' | 'alaman' | 'perorangan' | 'distribusi' | 'statistik' | 'download' | 'akun' | 'templates' | 'pengiriman' | 'penagihan' | 'sertifikat' | 'arsip' | 'renungan';

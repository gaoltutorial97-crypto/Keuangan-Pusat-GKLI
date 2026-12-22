import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  ScanLine,
  Search,
  UserCheck,
  Users,
  Save,
  Loader2,
} from 'lucide-react';
import { db } from './firebase';
import {
  ActiveStatus,
  AppSettings,
  BaptisSidiStatus,
  Church,
  MaritalStatus,
  MemberCategory,
  MutationStatus,
  OfficialRole,
  OfficialServiceStatus,
} from './types';
import {
  DEFAULT_RETIREMENT_AGE,
  EDUCATION_OPTIONS,
  MEMBER_CATEGORIES,
  OFFICIAL_ROLES,
  OFFICIAL_STATUSES,
  calculateRetirementDate,
  formatTanggalID,
  getRealChurches,
  getRetirementInfo,
  normalizeDigits,
  suggestCategory,
} from './statistikUtils';
import DocumentScannerPanel from './components/DocumentScannerPanel';

const PublicStatistikForm: React.FC = () => {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const lockedChurchParam = urlParams.get('gereja') || '';

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [churches, setChurches] = useState<Church[]>([]);
  const [isLoadingChurches, setIsLoadingChurches] = useState(true);
  const [churchSearch, setChurchSearch] = useState('');
  const [selectedChurchId, setSelectedChurchId] = useState(lockedChurchParam);
  const [activeTab, setActiveTab] = useState<'scan' | 'manual' | 'pelayan'>('scan');

  const [successInfo, setSuccessInfo] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  // Manual member + optional KK form
  const [includeKK, setIncludeKK] = useState(false);
  const [noKK, setNoKK] = useState('');
  const [memberForm, setMemberForm] = useState({
    nik: '',
    namaLengkap: '',
    jenisKelamin: 'Laki-laki' as 'Laki-laki' | 'Perempuan',
    tempatLahir: '',
    tanggalLahir: '',
    hubunganKeluarga: 'Kepala Keluarga',
    statusPerkawinan: 'Belum Kawin' as MaritalStatus,
    pendidikan: '',
    pekerjaan: '',
    statusBaptis: 'Sudah' as BaptisSidiStatus,
    tanggalBaptis: '',
    statusSidi: 'Sudah' as BaptisSidiStatus,
    tanggalSidi: '',
    kategori: 'Pemuda' as MemberCategory,
    statusKeaktifan: 'Aktif' as ActiveStatus,
    statusMutasi: 'Tetap' as MutationStatus,
    tanggalMutasi: '',
    catatanMutasi: '',
    alamat: '',
    noHp: '',
  });

  // Official (Pendeta / Penatua) form
  const [officialForm, setOfficialForm] = useState({
    jabatan: 'Penatua' as OfficialRole,
    namaLengkap: '',
    gelar: '',
    jenisKelamin: 'Laki-laki' as 'Laki-laki' | 'Perempuan',
    tempatLahir: '',
    tanggalLahir: '',
    tanggalTahbisan: '',
    usiaPensiun: DEFAULT_RETIREMENT_AGE,
    tanggalPensiun: '',
    statusPelayanan: 'Aktif' as OfficialServiceStatus,
    noHp: '',
    alamat: '',
    catatan: '',
  });

  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, 'settings', 'config'), (snap) => {
      if (snap.exists()) setSettings(snap.data() as AppSettings);
    });
    const unsubChurches = onSnapshot(collection(db, 'churches'), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Church, 'id'>) }));
      setChurches(list);
      setIsLoadingChurches(false);
    }, () => {
      setIsLoadingChurches(false);
    });
    return () => {
      unsubSettings();
      unsubChurches();
    };
  }, []);

  const realChurches = useMemo(
    () => getRealChurches(churches).sort((a, b) => (a.nama || '').localeCompare(b.nama || '')),
    [churches]
  );

  const selectedChurch = useMemo(
    () => realChurches.find((c) => c.id === selectedChurchId) || null,
    [realChurches, selectedChurchId]
  );

  const isLocked = Boolean(lockedChurchParam && selectedChurch);

  const filteredChurchChoices = useMemo(() => {
    const q = churchSearch.trim().toLowerCase();
    if (!q) return realChurches;
    return realChurches.filter(
      (c) =>
        (c.nama || '').toLowerCase().includes(q) ||
        (c.resort || '').toLowerCase().includes(q) ||
        (c.wilayah || '').toLowerCase().includes(q)
    );
  }, [realChurches, churchSearch]);

  const handleSaveManualMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChurchId) {
      setErrorMsg('Pilih gereja / jemaat terlebih dahulu.');
      return;
    }
    if (!memberForm.namaLengkap.trim()) {
      setErrorMsg('Nama lengkap wajib diisi.');
      return;
    }
    const nikClean = normalizeDigits(memberForm.nik, 16);
    if (nikClean && nikClean.length !== 16) {
      setErrorMsg('NIK harus tepat 16 digit atau dikosongkan.');
      return;
    }
    const kkClean = normalizeDigits(noKK, 16);
    if (includeKK && kkClean && kkClean.length !== 16) {
      setErrorMsg('Nomor KK harus tepat 16 digit atau dikosongkan.');
      return;
    }

    setIsSaving(true);
    setErrorMsg('');
    setSuccessInfo('');

    try {
      let familyId = '';
      if (includeKK) {
        const famRef = await addDoc(collection(db, 'families'), {
          gerejaId: selectedChurchId,
          noKK: kkClean,
          kepalaKeluarga: memberForm.namaLengkap.trim().slice(0, 200),
          alamat: memberForm.alamat.trim().slice(0, 500),
          rtRw: '',
          kelurahan: '',
          kecamatan: '',
          kabupaten: '',
          provinsi: '',
          kodePos: '',
          source: 'public_form',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        familyId = famRef.id;
      }

      await addDoc(collection(db, 'members'), {
        gerejaId: selectedChurchId,
        familyId,
        nik: nikClean,
        namaLengkap: memberForm.namaLengkap.trim().slice(0, 200),
        jenisKelamin: memberForm.jenisKelamin,
        tempatLahir: memberForm.tempatLahir.trim().slice(0, 120),
        tanggalLahir: memberForm.tanggalLahir || '',
        hubunganKeluarga: memberForm.hubunganKeluarga.trim().slice(0, 80),
        agama: 'Kristen',
        statusPerkawinan: memberForm.statusPerkawinan,
        pendidikan: memberForm.pendidikan.trim().slice(0, 100),
        pekerjaan: memberForm.pekerjaan.trim().slice(0, 150),
        statusBaptis: memberForm.statusBaptis,
        tanggalBaptis: memberForm.tanggalBaptis || '',
        statusSidi: memberForm.statusSidi,
        tanggalSidi: memberForm.tanggalSidi || '',
        kategori: memberForm.kategori,
        statusKeaktifan: memberForm.statusKeaktifan,
        statusMutasi: memberForm.statusMutasi,
        tanggalMutasi: memberForm.tanggalMutasi || '',
        catatanMutasi: memberForm.catatanMutasi.trim().slice(0, 500),
        alamat: memberForm.alamat.trim().slice(0, 500),
        noHp: memberForm.noHp.trim().slice(0, 30),
        source: 'public_form',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSuccessInfo(
        `Terima kasih! Data "${memberForm.namaLengkap.trim()}" telah langsung tercatat aktif di database pusat ${selectedChurch?.nama || ''}.`
      );
      setNoKK('');
      setMemberForm({
        nik: '',
        namaLengkap: '',
        jenisKelamin: 'Laki-laki',
        tempatLahir: '',
        tanggalLahir: '',
        hubunganKeluarga: 'Kepala Keluarga',
        statusPerkawinan: 'Belum Kawin',
        pendidikan: '',
        pekerjaan: '',
        statusBaptis: 'Sudah',
        tanggalBaptis: '',
        statusSidi: 'Sudah',
        tanggalSidi: '',
        kategori: 'Pemuda',
        statusKeaktifan: 'Aktif',
        statusMutasi: 'Tetap',
        tanggalMutasi: '',
        catatanMutasi: '',
        alamat: '',
        noHp: '',
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengirim data. Silakan periksa kembali isian Anda.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChurchId) {
      setErrorMsg('Pilih gereja / jemaat terlebih dahulu.');
      return;
    }
    if (!officialForm.namaLengkap.trim() || !officialForm.tanggalLahir) {
      setErrorMsg('Nama lengkap dan tanggal lahir wajib diisi.');
      return;
    }
    const targetRetire = calculateRetirementDate(officialForm.tanggalLahir, DEFAULT_RETIREMENT_AGE);
    if (!targetRetire) {
      setErrorMsg('Format tanggal lahir tidak valid.');
      return;
    }

    setIsSaving(true);
    setErrorMsg('');
    setSuccessInfo('');

    try {
      await addDoc(collection(db, 'church_officials'), {
        gerejaId: selectedChurchId,
        jabatan: officialForm.jabatan,
        namaLengkap: officialForm.namaLengkap.trim().slice(0, 200),
        gelar: officialForm.gelar.trim().slice(0, 100),
        jenisKelamin: officialForm.jenisKelamin,
        tempatLahir: officialForm.tempatLahir.trim().slice(0, 120),
        tanggalLahir: officialForm.tanggalLahir,
        tanggalTahbisan: officialForm.tanggalTahbisan || '',
        usiaPensiun: DEFAULT_RETIREMENT_AGE,
        tanggalPensiun: targetRetire,
        pensiunManualOverride: false,
        statusPelayanan: officialForm.statusPelayanan,
        noHp: officialForm.noHp.trim().slice(0, 30),
        alamat: officialForm.alamat.trim().slice(0, 500),
        catatan: officialForm.catatan.trim().slice(0, 500),
        source: 'public_form',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSuccessInfo(
        `Terima kasih! Data ${officialForm.jabatan} "${officialForm.namaLengkap.trim()}" telah langsung tercatat aktif di pusat (estimasi pensiun usia 65 thn: ${formatTanggalID(targetRetire)}).`
      );
      setOfficialForm({
        jabatan: 'Penatua',
        namaLengkap: '',
        gelar: '',
        jenisKelamin: 'Laki-laki',
        tempatLahir: '',
        tanggalLahir: '',
        tanggalTahbisan: '',
        usiaPensiun: DEFAULT_RETIREMENT_AGE,
        tanggalPensiun: '',
        statusPelayanan: 'Aktif',
        noHp: '',
        alamat: '',
        catatan: '',
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengirim data pelayan.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans py-6 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {settings?.logoUrl && (
                <img
                  src={settings.logoUrl}
                  alt="Logo"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-lg object-contain border border-slate-200 p-1 bg-white"
                />
              )}
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                  Formulir Statistik Jemaat
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  {settings?.title || 'Forum Keuangan GKLI'} · Terintegrasi langsung ke database pusat
                </p>
              </div>
            </div>
            <a
              href="/"
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline whitespace-nowrap shrink-0"
            >
              Halaman Utama
            </a>
          </div>
        </div>

        {/* Church Lock or Selector */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          {isLoadingChurches ? (
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" /> Memuat daftar gereja...
            </div>
          ) : isLocked && selectedChurch ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                  <Lock size={12} /> Gereja Tujuan (Terkunci dari Link Khusus)
                </div>
                <div className="text-base font-bold text-slate-900 mt-0.5">{selectedChurch.nama}</div>
                <div className="text-xs text-slate-500">
                  Resort: {selectedChurch.resort} · Wilayah: {selectedChurch.wilayah || '-'}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                Pilih Gereja / Jemaat Anda *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={churchSearch}
                    onChange={(e) => setChurchSearch(e.target.value)}
                    placeholder="Ketik nama gereja atau resort..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30"
                  />
                </div>
                <select
                  value={selectedChurchId}
                  onChange={(e) => setSelectedChurchId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-gold-500/30"
                >
                  <option value="">-- Pilih Gereja / Jemaat --</option>
                  {filteredChurchChoices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nama} ({c.resort})
                    </option>
                  ))}
                </select>
              </div>
              {lockedChurchParam && !selectedChurch && (
                <p className="text-xs text-amber-700">
                  ID gereja pada link tidak ditemukan. Silakan pilih nama gereja Anda dari daftar di atas.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Success / Error Banner */}
        {successInfo && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-start gap-2.5">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-700" />
            <span>{successInfo}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-start gap-2.5">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Mode Switch */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {[
            { id: 'scan', label: 'Scan KK / KTP Otomatis', icon: ScanLine },
            { id: 'manual', label: 'Input Anggota / KK Manual', icon: Users },
            { id: 'pelayan', label: 'Data Pendeta & Penatua', icon: UserCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id as 'scan' | 'manual' | 'pelayan');
                  setErrorMsg('');
                  setSuccessInfo('');
                }}
                className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Document Scanner */}
        {activeTab === 'scan' && (
          <DocumentScannerPanel
            gerejaId={selectedChurchId}
            gerejaNama={selectedChurch?.nama}
            source="public_form"
            onSaved={(summary) => {
              setSuccessInfo(
                `Berhasil mengirim ${summary.memberCount} anggota (${summary.kepalaKeluarga}) langsung ke database pusat ${selectedChurch?.nama || ''}. Anda dapat memindai KK/KTP berikutnya.`
              );
            }}
          />
        )}

        {/* Tab 2: Manual Member Input */}
        {activeTab === 'manual' && (
          <form onSubmit={handleSaveManualMember} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Input Data Anggota Jemaat</h2>
              <p className="text-xs text-slate-500 mt-0.5">Data akan langsung aktif di database pusat.</p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeKK}
                onChange={(e) => setIncludeKK(e.target.checked)}
              />
              Catat sekaligus sebagai Kepala Keluarga / Kartu Keluarga (KK) baru
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {includeKK && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nomor KK (16 digit)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={noKK}
                    onChange={(e) => setNoKK(normalizeDigits(e.target.value, 16))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  value={memberForm.namaLengkap}
                  onChange={(e) => setMemberForm((p) => ({ ...p, namaLengkap: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">NIK (16 digit)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={memberForm.nik}
                  onChange={(e) => setMemberForm((p) => ({ ...p, nik: normalizeDigits(e.target.value, 16) }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Kelamin</label>
                <select
                  value={memberForm.jenisKelamin}
                  onChange={(e) => {
                    const g = e.target.value as 'Laki-laki' | 'Perempuan';
                    setMemberForm((p) => ({
                      ...p,
                      jenisKelamin: g,
                      kategori: suggestCategory(p.tanggalLahir, g, p.statusPerkawinan),
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Hubungan Keluarga</label>
                <input
                  type="text"
                  value={memberForm.hubunganKeluarga}
                  onChange={(e) => setMemberForm((p) => ({ ...p, hubunganKeluarga: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={memberForm.tempatLahir}
                  onChange={(e) => setMemberForm((p) => ({ ...p, tempatLahir: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Lahir</label>
                <input
                  type="date"
                  value={memberForm.tanggalLahir}
                  onChange={(e) => {
                    const d = e.target.value;
                    setMemberForm((p) => ({
                      ...p,
                      tanggalLahir: d,
                      kategori: suggestCategory(d, p.jenisKelamin, p.statusPerkawinan),
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Perkawinan</label>
                <select
                  value={memberForm.statusPerkawinan}
                  onChange={(e) => {
                    const ms = e.target.value as MaritalStatus;
                    setMemberForm((p) => ({
                      ...p,
                      statusPerkawinan: ms,
                      kategori: suggestCategory(p.tanggalLahir, p.jenisKelamin, ms),
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  <option value="Belum Kawin">Belum Kawin</option>
                  <option value="Kawin">Kawin</option>
                  <option value="Cerai Hidup">Cerai Hidup</option>
                  <option value="Cerai Mati">Cerai Mati</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kategori Jemaat</label>
                <select
                  value={memberForm.kategori}
                  onChange={(e) => setMemberForm((p) => ({ ...p, kategori: e.target.value as MemberCategory }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  {MEMBER_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pendidikan Terakhir</label>
                <input
                  list="pub-edu"
                  type="text"
                  value={memberForm.pendidikan}
                  onChange={(e) => setMemberForm((p) => ({ ...p, pendidikan: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
                <datalist id="pub-edu">
                  {EDUCATION_OPTIONS.map((ed) => <option key={ed} value={ed} />)}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pekerjaan</label>
                <input
                  type="text"
                  value={memberForm.pekerjaan}
                  onChange={(e) => setMemberForm((p) => ({ ...p, pekerjaan: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Baptis</label>
                <select
                  value={memberForm.statusBaptis}
                  onChange={(e) => setMemberForm((p) => ({ ...p, statusBaptis: e.target.value as BaptisSidiStatus }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  <option value="Sudah">Sudah Baptis</option>
                  <option value="Belum">Belum Baptis</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Sidi</label>
                <select
                  value={memberForm.statusSidi}
                  onChange={(e) => setMemberForm((p) => ({ ...p, statusSidi: e.target.value as BaptisSidiStatus }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  <option value="Sudah">Sudah Sidi</option>
                  <option value="Belum">Belum Sidi</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Keaktifan</label>
                <select
                  value={memberForm.statusKeaktifan}
                  onChange={(e) => setMemberForm((p) => ({ ...p, statusKeaktifan: e.target.value as ActiveStatus }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                  <option value="Pindah">Pindah</option>
                  <option value="Meninggal">Meninggal</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Mutasi</label>
                <select
                  value={memberForm.statusMutasi}
                  onChange={(e) => setMemberForm((p) => ({ ...p, statusMutasi: e.target.value as MutationStatus }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  <option value="Tetap">Tetap</option>
                  <option value="Masuk">Masuk</option>
                  <option value="Keluar">Keluar</option>
                  <option value="Meninggal">Meninggal</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">No. HP / WhatsApp</label>
                <input
                  type="text"
                  value={memberForm.noHp}
                  onChange={(e) => setMemberForm((p) => ({ ...p, noHp: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alamat Lengkap</label>
                <input
                  type="text"
                  value={memberForm.alamat}
                  onChange={(e) => setMemberForm((p) => ({ ...p, alamat: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="submit"
                disabled={isSaving || !selectedChurchId}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {isSaving ? 'Mengirim...' : 'Kirim ke Database Pusat'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 3: Pendeta & Penatua Input */}
        {activeTab === 'pelayan' && (
          <form onSubmit={handleSaveOfficial} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Input Data Pendeta & Penatua</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tanggal pensiun dihitung otomatis pada usia 65 tahun sejak tanggal lahir.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jabatan *</label>
                <select
                  value={officialForm.jabatan}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, jabatan: e.target.value as OfficialRole }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  {OFFICIAL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Kelamin</label>
                <select
                  value={officialForm.jenisKelamin}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, jenisKelamin: e.target.value as 'Laki-laki' | 'Perempuan' }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  value={officialForm.namaLengkap}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, namaLengkap: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gelar (Opsional)</label>
                <input
                  type="text"
                  value={officialForm.gelar}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, gelar: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={officialForm.tempatLahir}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, tempatLahir: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Lahir *</label>
                <input
                  type="date"
                  required
                  value={officialForm.tanggalLahir}
                  onChange={(e) => {
                    const dob = e.target.value;
                    setOfficialForm((p) => ({
                      ...p,
                      tanggalLahir: dob,
                      tanggalPensiun: calculateRetirementDate(dob, DEFAULT_RETIREMENT_AGE),
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Tahbisan</label>
                <input
                  type="date"
                  value={officialForm.tanggalTahbisan}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, tanggalTahbisan: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Pelayanan</label>
                <select
                  value={officialForm.statusPelayanan}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, statusPelayanan: e.target.value as OfficialServiceStatus }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                >
                  {OFFICIAL_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">No. HP / WhatsApp</label>
                <input
                  type="text"
                  value={officialForm.noHp}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, noHp: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alamat</label>
                <input
                  type="text"
                  value={officialForm.alamat}
                  onChange={(e) => setOfficialForm((p) => ({ ...p, alamat: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              {officialForm.tanggalLahir && (
                <div className="sm:col-span-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <b>Estimasi Pensiun (Usia 65 Tahun):</b>{' '}
                  <span className="font-mono tabular-nums font-bold">
                    {formatTanggalID(officialForm.tanggalPensiun)}
                  </span>{' '}
                  · {getRetirementInfo(officialForm).label} ({getRetirementInfo(officialForm).countdownText})
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="submit"
                disabled={isSaving || !selectedChurchId}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {isSaving ? 'Mengirim...' : 'Kirim Data Pelayan'}
              </button>
            </div>
          </form>
        )}

        <footer className="text-center text-[11px] text-slate-400 pb-6">
          Data yang dikirim melalui formulir ini langsung tercatat aman di pusat administrasi {settings?.title || 'GKLI'}.
        </footer>
      </div>
    </div>
  );
};

export default PublicStatistikForm;

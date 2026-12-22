import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Home,
  Link2,
  Lock,
  MessageCircle,
  Plus,
  Printer,
  ScanLine,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
} from 'recharts';
import { db } from '../firebase';
import {
  ActiveStatus,
  AppSettings,
  BaptisSidiStatus,
  Church,
  ChurchOfficial,
  Family,
  MaritalStatus,
  Member,
  MemberCategory,
  MutationStatus,
  OfficialRole,
  OfficialServiceStatus,
} from '../types';
import {
  DEFAULT_RETIREMENT_AGE,
  EDUCATION_OPTIONS,
  MEMBER_CATEGORIES,
  OFFICIAL_ROLES,
  OFFICIAL_STATUSES,
  OperationType,
  buildStatistikUrl,
  calculateAge,
  calculateRetirementDate,
  exportStatistikFile,
  formatTanggalID,
  formatWaNumber,
  getRealChurches,
  getRetirementInfo,
  handleFirestoreError,
  normalizeDigits,
  suggestCategory,
} from '../statistikUtils';
import DocumentScannerPanel from './DocumentScannerPanel';

interface StatistikJemaatProps {
  churches: Church[];
  appSettings: AppSettings;
  isAuthorized: boolean;
  onRequestLogin: () => void;
}

type SubTab = 'ringkasan' | 'anggota' | 'scan' | 'pelayan' | 'link_ekspor';

const CATEGORY_COLORS: Record<MemberCategory, string> = {
  ASM: '#3b82f6',
  Pemuda: '#0d9488',
  Bapak: '#1e293b',
  Ibu: '#b45309',
  Lansia: '#64748b',
};

const emptyMemberForm = (gerejaId = '') => ({
  id: '',
  gerejaId,
  familyId: '',
  nik: '',
  namaLengkap: '',
  jenisKelamin: 'Laki-laki' as 'Laki-laki' | 'Perempuan',
  tempatLahir: '',
  tanggalLahir: '',
  hubunganKeluarga: 'Kepala Keluarga',
  agama: 'Kristen',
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

const emptyFamilyForm = (gerejaId = '') => ({
  id: '',
  gerejaId,
  noKK: '',
  kepalaKeluarga: '',
  alamat: '',
  rtRw: '',
  kelurahan: '',
  kecamatan: '',
  kabupaten: '',
  provinsi: '',
  kodePos: '',
});

const emptyOfficialForm = (gerejaId = '') => ({
  id: '',
  gerejaId,
  jabatan: 'Pendeta' as OfficialRole,
  namaLengkap: '',
  gelar: '',
  jenisKelamin: 'Laki-laki' as 'Laki-laki' | 'Perempuan',
  tempatLahir: '',
  tanggalLahir: '',
  tanggalTahbisan: '',
  usiaPensiun: DEFAULT_RETIREMENT_AGE,
  tanggalPensiun: '',
  pensiunManualOverride: false,
  statusPelayanan: 'Aktif' as OfficialServiceStatus,
  noHp: '',
  alamat: '',
  catatan: '',
});

const StatistikJemaat: React.FC<StatistikJemaatProps> = ({
  churches,
  appSettings,
  isAuthorized,
  onRequestLogin,
}) => {
  const realChurches = useMemo(
    () =>
      getRealChurches(churches).sort((a, b) =>
        (a.nama || '').localeCompare(b.nama || '')
      ),
    [churches]
  );

  const churchMap = useMemo(
    () => new Map(realChurches.map((c) => [c.id, c])),
    [realChurches]
  );

  const [subTab, setSubTab] = useState<SubTab>('ringkasan');
  const [dataViewMode, setDataViewMode] = useState<'anggota' | 'kk'>('anggota');

  // Firestore data
  const [families, setFamilies] = useState<Family[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [officials, setOfficials] = useState<ChurchOfficial[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dbError, setDbError] = useState('');

  // Shared Filters
  const [filterWilayah, setFilterWilayah] = useState('Semua Wilayah');
  const [filterResort, setFilterResort] = useState('Semua Resort');
  const [filterGerejaId, setFilterGerejaId] = useState('Semua Gereja');
  const [filterKategori, setFilterKategori] = useState('Semua Kategori');
  const [filterBaptis, setFilterBaptis] = useState('Semua');
  const [filterSidi, setFilterSidi] = useState('Semua');
  const [filterKeaktifan, setFilterKeaktifan] = useState('Semua');
  const [filterMutasi, setFilterMutasi] = useState('Semua');
  const [searchQuery, setSearchQuery] = useState('');

  // Official filters
  const [filterJabatan, setFilterJabatan] = useState('Semua');
  const [filterPensiunWindow, setFilterPensiunWindow] = useState('semua');

  // Scanner church target
  const [scanGerejaId, setScanGerejaId] = useState('');

  // Link search
  const [linkSearch, setLinkSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  // Modals & forms
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [memberForm, setMemberForm] = useState(emptyMemberForm());
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [familyForm, setFamilyForm] = useState(emptyFamilyForm());
  const [showOfficialModal, setShowOfficialModal] = useState(false);
  const [officialForm, setOfficialForm] = useState(emptyOfficialForm());
  const [selectedFamilyDetail, setSelectedFamilyDetail] = useState<Family | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'member' | 'family' | 'official'; id: string; label: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 3800);
  };

  // Subscribe to statistics collections only when authorized
  useEffect(() => {
    if (!isAuthorized) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setDbError('');
    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 3) setIsLoading(false);
    };

    const unsubFamilies = onSnapshot(
      query(collection(db, 'families'), limit(2000)),
      (snap) => {
        setFamilies(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Family, 'id'>) })));
        markLoaded();
      },
      (err) => {
        setIsLoading(false);
        setDbError('Gagal memuat data Kartu Keluarga. Pastikan akun Anda memiliki akses Admin/Staf.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'families');
        } catch (e) {
          console.error(e);
        }
      }
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'members'), limit(3000)),
      (snap) => {
        setMembers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) })));
        markLoaded();
      },
      (err) => {
        setIsLoading(false);
        setDbError('Gagal memuat data Anggota Jemaat. Pastikan akun Anda memiliki akses Admin/Staf.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'members');
        } catch (e) {
          console.error(e);
        }
      }
    );

    const unsubOfficials = onSnapshot(
      query(collection(db, 'church_officials'), limit(1500)),
      (snap) => {
        setOfficials(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChurchOfficial, 'id'>) })));
        markLoaded();
      },
      (err) => {
        setIsLoading(false);
        setDbError('Gagal memuat data Pendeta & Penatua.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'church_officials');
        } catch (e) {
          console.error(e);
        }
      }
    );

    return () => {
      unsubFamilies();
      unsubMembers();
      unsubOfficials();
    };
  }, [isAuthorized]);

  // Unique Filter Options
  const wilayahOptions = useMemo(() => {
    const set = new Set<string>();
    realChurches.forEach((c) => {
      if (c.wilayah && c.wilayah !== '-') set.add(c.wilayah);
    });
    return ['Semua Wilayah', ...Array.from(set).sort()];
  }, [realChurches]);

  const resortOptions = useMemo(() => {
    const set = new Set<string>();
    realChurches.forEach((c) => {
      if (filterWilayah !== 'Semua Wilayah' && c.wilayah !== filterWilayah) return;
      if (c.resort && c.resort !== '-') set.add(c.resort);
    });
    return ['Semua Resort', ...Array.from(set).sort()];
  }, [realChurches, filterWilayah]);

  const filteredChurches = useMemo(() => {
    return realChurches.filter((c) => {
      if (filterWilayah !== 'Semua Wilayah' && c.wilayah !== filterWilayah) return false;
      if (filterResort !== 'Semua Resort' && c.resort !== filterResort) return false;
      if (filterGerejaId !== 'Semua Gereja' && c.id !== filterGerejaId) return false;
      return true;
    });
  }, [realChurches, filterWilayah, filterResort, filterGerejaId]);

  const allowedChurchIds = useMemo(
    () => new Set(filteredChurches.map((c) => c.id)),
    [filteredChurches]
  );

  const familyMap = useMemo(() => new Map(families.map((f) => [f.id, f])), [families]);

  // Filtered Families
  const filteredFamilies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return families.filter((f) => {
      if (!allowedChurchIds.has(f.gerejaId)) return false;
      if (!q) return true;
      const c = churchMap.get(f.gerejaId);
      return (
        (f.kepalaKeluarga || '').toLowerCase().includes(q) ||
        (f.noKK || '').toLowerCase().includes(q) ||
        (f.alamat || '').toLowerCase().includes(q) ||
        (c?.nama || '').toLowerCase().includes(q)
      );
    });
  }, [families, allowedChurchIds, searchQuery, churchMap]);

  // Filtered Members
  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (!allowedChurchIds.has(m.gerejaId)) return false;
      if (filterKategori !== 'Semua Kategori' && m.kategori !== filterKategori) return false;
      if (filterBaptis !== 'Semua' && m.statusBaptis !== filterBaptis) return false;
      if (filterSidi !== 'Semua' && m.statusSidi !== filterSidi) return false;
      if (filterKeaktifan !== 'Semua' && m.statusKeaktifan !== filterKeaktifan) return false;
      if (filterMutasi !== 'Semua' && m.statusMutasi !== filterMutasi) return false;
      if (!q) return true;
      const f = m.familyId ? familyMap.get(m.familyId) : undefined;
      const c = churchMap.get(m.gerejaId);
      return (
        (m.namaLengkap || '').toLowerCase().includes(q) ||
        (m.nik || '').toLowerCase().includes(q) ||
        (m.pekerjaan || '').toLowerCase().includes(q) ||
        (f?.noKK || '').toLowerCase().includes(q) ||
        (c?.nama || '').toLowerCase().includes(q)
      );
    });
  }, [
    members,
    allowedChurchIds,
    filterKategori,
    filterBaptis,
    filterSidi,
    filterKeaktifan,
    filterMutasi,
    searchQuery,
    familyMap,
    churchMap,
  ]);

  // Filtered Officials (sorted by nearest retirement date)
  const filteredOfficials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return officials
      .filter((o) => {
        if (!allowedChurchIds.has(o.gerejaId)) return false;
        if (filterJabatan !== 'Semua' && o.jabatan !== filterJabatan) return false;
        const info = getRetirementInfo(o);
        if (filterPensiunWindow === '1thn' && !(info.totalDaysLeft !== null && info.totalDaysLeft > 0 && info.totalDaysLeft <= 365)) return false;
        if (filterPensiunWindow === '3thn' && !(info.totalDaysLeft !== null && info.totalDaysLeft > 0 && info.totalDaysLeft <= 365 * 3)) return false;
        if (filterPensiunWindow === '5thn' && !(info.totalDaysLeft !== null && info.totalDaysLeft > 0 && info.totalDaysLeft <= 365 * 5)) return false;
        if (filterPensiunWindow === 'sudah' && info.statusKey !== 'retired') return false;
        if (!q) return true;
        const c = churchMap.get(o.gerejaId);
        return (
          (o.namaLengkap || '').toLowerCase().includes(q) ||
          (o.gelar || '').toLowerCase().includes(q) ||
          (c?.nama || '').toLowerCase().includes(q) ||
          (o.noHp || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.tanggalPensiun || '9999-12-31').localeCompare(b.tanggalPensiun || '9999-12-31'));
  }, [officials, allowedChurchIds, filterJabatan, filterPensiunWindow, searchQuery, churchMap]);

  // Aggregate KPIs & Chart Data (scoped to wilayah/resort/gereja)
  const scopeMembers = useMemo(
    () => members.filter((m) => allowedChurchIds.has(m.gerejaId)),
    [members, allowedChurchIds]
  );
  const scopeActiveMembers = useMemo(
    () => scopeMembers.filter((m) => m.statusKeaktifan !== 'Meninggal' && m.statusKeaktifan !== 'Pindah'),
    [scopeMembers]
  );
  const scopeFamilies = useMemo(
    () => families.filter((f) => allowedChurchIds.has(f.gerejaId)),
    [families, allowedChurchIds]
  );
  const scopeOfficials = useMemo(
    () => officials.filter((o) => allowedChurchIds.has(o.gerejaId)),
    [officials, allowedChurchIds]
  );

  const kpis = useMemo(() => {
    const baptis = scopeActiveMembers.filter((m) => m.statusBaptis === 'Sudah').length;
    const sidi = scopeActiveMembers.filter((m) => m.statusSidi === 'Sudah').length;
    const male = scopeActiveMembers.filter((m) => m.jenisKelamin === 'Laki-laki').length;
    const female = scopeActiveMembers.filter((m) => m.jenisKelamin === 'Perempuan').length;
    const activeOff = scopeOfficials.filter((o) => o.statusPelayanan === 'Aktif');
    const pendetaAktif = activeOff.filter((o) => o.jabatan === 'Pendeta').length;
    const penatuaAktif = activeOff.filter((o) => o.jabatan === 'Penatua').length;
    const retireSoon = activeOff.filter((o) => {
      const info = getRetirementInfo(o);
      return info.totalDaysLeft !== null && info.totalDaysLeft <= 365 * 3;
    }).length;
    return {
      totalJiwa: scopeActiveMembers.length,
      male,
      female,
      totalKK: scopeFamilies.length,
      baptis,
      sidi,
      pendetaAktif,
      penatuaAktif,
      totalOffAktif: activeOff.length,
      retireSoon,
    };
  }, [scopeActiveMembers, scopeFamilies, scopeOfficials]);

  const categoryChartData = useMemo(
    () =>
      MEMBER_CATEGORIES.map((cat) => ({
        name: cat,
        jumlah: scopeActiveMembers.filter((m) => m.kategori === cat).length,
        fill: CATEGORY_COLORS[cat],
      })),
    [scopeActiveMembers]
  );

  const resortChartData = useMemo(() => {
    const map = new Map<string, number>();
    scopeActiveMembers.forEach((m) => {
      const c = churchMap.get(m.gerejaId);
      const key = c?.resort || 'Lainnya';
      map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, jumlah]) => ({ name: name.length > 16 ? name.slice(0, 15) + '…' : name, jumlah }))
      .sort((a, b) => b.jumlah - a.jumlah)
      .slice(0, 8);
  }, [scopeActiveMembers, churchMap]);

  const mutationChartData = useMemo(
    () =>
      (['Tetap', 'Masuk', 'Keluar', 'Meninggal'] as MutationStatus[]).map((st) => ({
        name: st,
        jumlah: scopeMembers.filter((m) => m.statusMutasi === st).length,
      })),
    [scopeMembers]
  );

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    parts.push(`Wilayah: ${filterWilayah}`);
    parts.push(`Resort: ${filterResort}`);
    if (filterGerejaId !== 'Semua Gereja') {
      parts.push(`Gereja: ${churchMap.get(filterGerejaId)?.nama || filterGerejaId}`);
    }
    if (filterKategori !== 'Semua Kategori') parts.push(`Kategori: ${filterKategori}`);
    if (searchQuery.trim()) parts.push(`Cari: "${searchQuery.trim()}"`);
    return parts.join(' | ');
  }, [filterWilayah, filterResort, filterGerejaId, filterKategori, searchQuery, churchMap]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify('success', 'Link berhasil disalin.');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2000);
    } catch {
      notify('error', 'Tidak dapat menyalin link otomatis. Silakan salin manual.');
    }
  };

  // CRUD Handlers: Member
  const openAddMember = (prefillFamily?: Family) => {
    const defaultChurch =
      prefillFamily?.gerejaId ||
      (filterGerejaId !== 'Semua Gereja' ? filterGerejaId : realChurches[0]?.id || '');
    setMemberForm({
      ...emptyMemberForm(defaultChurch),
      familyId: prefillFamily?.id || '',
      alamat: prefillFamily?.alamat || '',
    });
    setShowMemberModal(true);
  };

  const openEditMember = (m: Member) => {
    setMemberForm({
      id: m.id,
      gerejaId: m.gerejaId,
      familyId: m.familyId || '',
      nik: m.nik || '',
      namaLengkap: m.namaLengkap || '',
      jenisKelamin: m.jenisKelamin,
      tempatLahir: m.tempatLahir || '',
      tanggalLahir: m.tanggalLahir || '',
      hubunganKeluarga: m.hubunganKeluarga || '',
      agama: m.agama || 'Kristen',
      statusPerkawinan: m.statusPerkawinan,
      pendidikan: m.pendidikan || '',
      pekerjaan: m.pekerjaan || '',
      statusBaptis: m.statusBaptis,
      tanggalBaptis: m.tanggalBaptis || '',
      statusSidi: m.statusSidi,
      tanggalSidi: m.tanggalSidi || '',
      kategori: m.kategori,
      statusKeaktifan: m.statusKeaktifan,
      statusMutasi: m.statusMutasi,
      tanggalMutasi: m.tanggalMutasi || '',
      catatanMutasi: m.catatanMutasi || '',
      alamat: m.alamat || '',
      noHp: m.noHp || '',
    });
    setShowMemberModal(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberForm.gerejaId || !memberForm.namaLengkap.trim()) {
      notify('error', 'Gereja dan Nama Lengkap wajib diisi.');
      return;
    }
    const nikClean = normalizeDigits(memberForm.nik, 16);
    if (nikClean && nikClean.length !== 16) {
      notify('error', 'NIK harus tepat 16 digit atau dikosongkan.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        gerejaId: memberForm.gerejaId,
        familyId: memberForm.familyId || '',
        nik: nikClean,
        namaLengkap: memberForm.namaLengkap.trim().slice(0, 200),
        jenisKelamin: memberForm.jenisKelamin,
        tempatLahir: memberForm.tempatLahir.trim().slice(0, 120),
        tanggalLahir: memberForm.tanggalLahir || '',
        hubunganKeluarga: memberForm.hubunganKeluarga.trim().slice(0, 80),
        agama: memberForm.agama.trim().slice(0, 60),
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
        updatedAt: serverTimestamp(),
      };

      if (memberForm.id) {
        await updateDoc(doc(db, 'members', memberForm.id), payload);
        notify('success', 'Data anggota berhasil diperbarui.');
      } else {
        await addDoc(collection(db, 'members'), {
          ...payload,
          source: 'admin',
          createdAt: serverTimestamp(),
        });
        notify('success', 'Anggota baru berhasil ditambahkan.');
      }
      setShowMemberModal(false);
    } catch (err: any) {
      notify('error', err?.message || 'Gagal menyimpan data anggota.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // CRUD Handlers: Family
  const openAddFamily = () => {
    const defaultChurch = filterGerejaId !== 'Semua Gereja' ? filterGerejaId : realChurches[0]?.id || '';
    setFamilyForm(emptyFamilyForm(defaultChurch));
    setShowFamilyModal(true);
  };

  const openEditFamily = (f: Family) => {
    setFamilyForm({
      id: f.id,
      gerejaId: f.gerejaId,
      noKK: f.noKK || '',
      kepalaKeluarga: f.kepalaKeluarga || '',
      alamat: f.alamat || '',
      rtRw: f.rtRw || '',
      kelurahan: f.kelurahan || '',
      kecamatan: f.kecamatan || '',
      kabupaten: f.kabupaten || '',
      provinsi: f.provinsi || '',
      kodePos: f.kodePos || '',
    });
    setShowFamilyModal(true);
  };

  const handleSaveFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!familyForm.gerejaId || !familyForm.kepalaKeluarga.trim()) {
      notify('error', 'Gereja dan Nama Kepala Keluarga wajib diisi.');
      return;
    }
    const noKKClean = normalizeDigits(familyForm.noKK, 16);
    if (noKKClean && noKKClean.length !== 16) {
      notify('error', 'Nomor KK harus tepat 16 digit atau dikosongkan.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        gerejaId: familyForm.gerejaId,
        noKK: noKKClean,
        kepalaKeluarga: familyForm.kepalaKeluarga.trim().slice(0, 200),
        alamat: familyForm.alamat.trim().slice(0, 500),
        rtRw: familyForm.rtRw.trim().slice(0, 30),
        kelurahan: familyForm.kelurahan.trim().slice(0, 120),
        kecamatan: familyForm.kecamatan.trim().slice(0, 120),
        kabupaten: familyForm.kabupaten.trim().slice(0, 120),
        provinsi: familyForm.provinsi.trim().slice(0, 120),
        kodePos: familyForm.kodePos.replace(/[^0-9]/g, '').slice(0, 12),
        updatedAt: serverTimestamp(),
      };
      if (familyForm.id) {
        await updateDoc(doc(db, 'families', familyForm.id), payload);
        notify('success', 'Data Kartu Keluarga diperbarui.');
      } else {
        await addDoc(collection(db, 'families'), {
          ...payload,
          source: 'admin',
          createdAt: serverTimestamp(),
        });
        notify('success', 'Kartu Keluarga baru ditambahkan.');
      }
      setShowFamilyModal(false);
    } catch (err: any) {
      notify('error', err?.message || 'Gagal menyimpan Kartu Keluarga.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // CRUD Handlers: Official (Pendeta & Penatua)
  const openAddOfficial = () => {
    const defaultChurch = filterGerejaId !== 'Semua Gereja' ? filterGerejaId : realChurches[0]?.id || '';
    setOfficialForm(emptyOfficialForm(defaultChurch));
    setShowOfficialModal(true);
  };

  const openEditOfficial = (o: ChurchOfficial) => {
    setOfficialForm({
      id: o.id,
      gerejaId: o.gerejaId,
      jabatan: o.jabatan,
      namaLengkap: o.namaLengkap,
      gelar: o.gelar || '',
      jenisKelamin: o.jenisKelamin,
      tempatLahir: o.tempatLahir || '',
      tanggalLahir: o.tanggalLahir,
      tanggalTahbisan: o.tanggalTahbisan || '',
      usiaPensiun: o.usiaPensiun || DEFAULT_RETIREMENT_AGE,
      tanggalPensiun: o.tanggalPensiun,
      pensiunManualOverride: Boolean(o.pensiunManualOverride),
      statusPelayanan: o.statusPelayanan,
      noHp: o.noHp || '',
      alamat: o.alamat || '',
      catatan: o.catatan || '',
    });
    setShowOfficialModal(true);
  };

  const updateOfficialDobOrAge = (dob: string, age: number, manualOverride: boolean) => {
    setOfficialForm((prev) => {
      const nextPensiun = manualOverride ? prev.tanggalPensiun : calculateRetirementDate(dob, age);
      return {
        ...prev,
        tanggalLahir: dob,
        usiaPensiun: age,
        pensiunManualOverride: manualOverride,
        tanggalPensiun: nextPensiun,
      };
    });
  };

  const handleSaveOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!officialForm.gerejaId || !officialForm.namaLengkap.trim() || !officialForm.tanggalLahir) {
      notify('error', 'Gereja, Nama Lengkap, dan Tanggal Lahir wajib diisi.');
      return;
    }
    const targetRetire =
      officialForm.tanggalPensiun ||
      calculateRetirementDate(officialForm.tanggalLahir, officialForm.usiaPensiun || DEFAULT_RETIREMENT_AGE);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetRetire)) {
      notify('error', 'Tanggal pensiun tidak valid.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        gerejaId: officialForm.gerejaId,
        jabatan: officialForm.jabatan,
        namaLengkap: officialForm.namaLengkap.trim().slice(0, 200),
        gelar: officialForm.gelar.trim().slice(0, 100),
        jenisKelamin: officialForm.jenisKelamin,
        tempatLahir: officialForm.tempatLahir.trim().slice(0, 120),
        tanggalLahir: officialForm.tanggalLahir,
        tanggalTahbisan: officialForm.tanggalTahbisan || '',
        usiaPensiun: Number(officialForm.usiaPensiun) || DEFAULT_RETIREMENT_AGE,
        tanggalPensiun: targetRetire,
        pensiunManualOverride: Boolean(officialForm.pensiunManualOverride),
        statusPelayanan: officialForm.statusPelayanan,
        noHp: officialForm.noHp.trim().slice(0, 30),
        alamat: officialForm.alamat.trim().slice(0, 500),
        catatan: officialForm.catatan.trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      };
      if (officialForm.id) {
        await updateDoc(doc(db, 'church_officials', officialForm.id), payload);
        notify('success', 'Data Pendeta/Penatua diperbarui.');
      } else {
        await addDoc(collection(db, 'church_officials'), {
          ...payload,
          source: 'admin',
          createdAt: serverTimestamp(),
        });
        notify('success', 'Data Pendeta/Penatua ditambahkan.');
      }
      setShowOfficialModal(false);
    } catch (err: any) {
      notify('error', err?.message || 'Gagal menyimpan data pelayan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      const colName =
        deleteTarget.type === 'member'
          ? 'members'
          : deleteTarget.type === 'family'
          ? 'families'
          : 'church_officials';
      await deleteDoc(doc(db, colName, deleteTarget.id));
      notify('success', `Data "${deleteTarget.label}" berhasil dihapus.`);
      setDeleteTarget(null);
      if (deleteTarget.type === 'family' && selectedFamilyDetail?.id === deleteTarget.id) {
        setSelectedFamilyDetail(null);
      }
    } catch (err: any) {
      notify('error', err?.message || 'Gagal menghapus data.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetFilters = () => {
    setFilterWilayah('Semua Wilayah');
    setFilterResort('Semua Resort');
    setFilterGerejaId('Semua Gereja');
    setFilterKategori('Semua Kategori');
    setFilterBaptis('Semua');
    setFilterSidi('Semua');
    setFilterKeaktifan('Semua');
    setFilterMutasi('Semua');
    setFilterJabatan('Semua');
    setFilterPensiunWindow('semua');
    setSearchQuery('');
  };

  // Unauthorized View Gate (PII Protection)
  if (!isAuthorized) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto text-slate-700">
          <Lock size={22} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Akses Khusus Admin & Staf Pusat</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Database statistik jemaat menyimpan data pribadi (NIK, Nomor KK, alamat, dan tanggal lahir pelayan) sehingga hanya dapat dibuka setelah masuk sebagai Admin atau Staf.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onRequestLogin}
            className="px-5 py-2.5 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Login Admin Sekarang
          </button>
          <a
            href={buildStatistikUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink size={15} />
            Buka Link Form Jemaat
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border shadow-lg text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-900 text-white border-emerald-700'
              : 'bg-red-900 text-white border-red-700'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header & Sub-Navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
              Database Statistik Jemaat
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Terintegrasi real-time dengan link pengisian jemaat · Usia pensiun standar Pendeta & Penatua: 65 tahun
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(buildStatistikUrl(), 'header-umum')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {copiedKey === 'header-umum' ? <Check size={14} className="text-emerald-600" /> : <Link2 size={14} />}
              Salin Link Umum
            </button>
            <button
              type="button"
              onClick={() => setSubTab('scan')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <ScanLine size={14} />
              Scan KK / KTP
            </button>
          </div>
        </div>

        {/* Sub-tab Segmented Bar */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto custom-scrollbar">
          {[
            { id: 'ringkasan', label: 'Ringkasan Analitik', icon: BarChart3 },
            { id: 'anggota', label: 'Anggota & KK', icon: Users },
            { id: 'scan', label: 'Scan KK & KTP', icon: ScanLine },
            { id: 'pelayan', label: 'Pendeta & Penatua', icon: UserCheck },
            { id: 'link_ekspor', label: 'Link & Ekspor', icon: Download },
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id as SubTab)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon size={14} />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Shared Filter Bar (for Ringkasan, Anggota, Pelayan) */}
        {(subTab === 'ringkasan' || subTab === 'anggota' || subTab === 'pelayan') && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  subTab === 'pelayan'
                    ? 'Cari nama pendeta / penatua...'
                    : 'Cari nama, NIK, No. KK, pekerjaan...'
                }
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:bg-white"
              />
            </div>

            <select
              value={filterWilayah}
              onChange={(e) => {
                setFilterWilayah(e.target.value);
                setFilterResort('Semua Resort');
                setFilterGerejaId('Semua Gereja');
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
            >
              {wilayahOptions.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>

            <select
              value={filterResort}
              onChange={(e) => {
                setFilterResort(e.target.value);
                setFilterGerejaId('Semua Gereja');
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
            >
              {resortOptions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <select
              value={filterGerejaId}
              onChange={(e) => setFilterGerejaId(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 max-w-[200px]"
            >
              <option value="Semua Gereja">Semua Gereja</option>
              {realChurches
                .filter((c) => {
                  if (filterWilayah !== 'Semua Wilayah' && c.wilayah !== filterWilayah) return false;
                  if (filterResort !== 'Semua Resort' && c.resort !== filterResort) return false;
                  return true;
                })
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.nama}</option>
                ))}
            </select>

            {subTab === 'anggota' && dataViewMode === 'anggota' && (
              <>
                <select
                  value={filterKategori}
                  onChange={(e) => setFilterKategori(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  <option value="Semua Kategori">Semua Kategori</option>
                  {MEMBER_CATEGORIES.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
                <select
                  value={filterBaptis}
                  onChange={(e) => setFilterBaptis(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  <option value="Semua">Baptis: Semua</option>
                  <option value="Sudah">Sudah Baptis</option>
                  <option value="Belum">Belum Baptis</option>
                </select>
                <select
                  value={filterSidi}
                  onChange={(e) => setFilterSidi(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  <option value="Semua">Sidi: Semua</option>
                  <option value="Sudah">Sudah Sidi</option>
                  <option value="Belum">Belum Sidi</option>
                </select>
                <select
                  value={filterKeaktifan}
                  onChange={(e) => setFilterKeaktifan(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  <option value="Semua">Keaktifan: Semua</option>
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                  <option value="Pindah">Pindah</option>
                  <option value="Meninggal">Meninggal</option>
                </select>
                <select
                  value={filterMutasi}
                  onChange={(e) => setFilterMutasi(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  <option value="Semua">Mutasi: Semua</option>
                  <option value="Tetap">Tetap</option>
                  <option value="Masuk">Masuk</option>
                  <option value="Keluar">Keluar</option>
                  <option value="Meninggal">Meninggal</option>
                </select>
              </>
            )}

            {subTab === 'pelayan' && (
              <>
                <select
                  value={filterJabatan}
                  onChange={(e) => setFilterJabatan(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  <option value="Semua">Semua Jabatan</option>
                  {OFFICIAL_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <select
                  value={filterPensiunWindow}
                  onChange={(e) => setFilterPensiunWindow(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  <option value="semua">Semua Masa Pensiun</option>
                  <option value="1thn">Segera Pensiun (&lt; 1 thn)</option>
                  <option value="3thn">Mendekati Pensiun (&le; 3 thn)</option>
                  <option value="5thn">Pensiun &le; 5 thn</option>
                  <option value="sudah">Sudah Masuk Pensiun</option>
                </select>
              </>
            )}

            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 underline px-1 whitespace-nowrap shrink-0"
            >
              Reset
            </button>
          </div>
        )}
      </div>

      {dbError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{dbError}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse space-y-3">
              <div className="h-3 w-24 bg-slate-200 rounded" />
              <div className="h-7 w-16 bg-slate-200 rounded" />
              <div className="h-3 w-32 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* ===================== SUBTAB 1: RINGKASAN ===================== */}
          {subTab === 'ringkasan' && (
            <div className="space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500">Total Jiwa Aktif</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                    {kpis.totalJiwa.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    L: {kpis.male} · P: {kpis.female}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500">Total Kartu Keluarga</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                    {kpis.totalKK.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    {filteredChurches.length} gereja terfilter
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500">Baptis & Sidi</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                    {kpis.sidi.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Baptis: {kpis.baptis} · Sidi: {kpis.sidi}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500">Pelayan Aktif</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                    {kpis.totalOffAktif.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Pendeta: {kpis.pendetaAktif} · Penatua: {kpis.penatuaAktif}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500">Pensiun &le; 3 Tahun</div>
                  <div className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${kpis.retireSoon > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
                    {kpis.retireSoon.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterPensiunWindow('3thn');
                        setSubTab('pelayan');
                      }}
                      className="text-gold-700 hover:underline font-semibold"
                    >
                      Lihat daftar pensiun
                    </button>
                  </div>
                </div>
              </div>

              {/* Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900">Distribusi Kategorial</h3>
                  <p className="text-xs text-slate-500 mb-4">ASM · Pemuda · Bapak · Ibu · Lansia</p>
                  {kpis.totalJiwa === 0 ? (
                    <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
                      Belum ada data anggota pada filter ini
                    </div>
                  ) : (
                    <div className="h-[240px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                          <RechartsTooltip />
                          <Bar dataKey="jumlah" radius={[4, 4, 0, 0]}>
                            {categoryChartData.map((entry) => (
                              <Cell key={entry.name} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900">Jemaat per Resort (Top 8)</h3>
                  <p className="text-xs text-slate-500 mb-4">Jumlah jiwa aktif per resort</p>
                  {resortChartData.length === 0 ? (
                    <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
                      Belum ada data sebaran resort
                    </div>
                  ) : (
                    <div className="h-[240px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={resortChartData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                          <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 10, fill: '#334155' }} />
                          <RechartsTooltip />
                          <Bar dataKey="jumlah" fill="#1e293b" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-slate-900">Komposisi Mutasi</h3>
                  <p className="text-xs text-slate-500 mb-4">Tetap · Masuk · Keluar · Meninggal</p>
                  {scopeMembers.length === 0 ? (
                    <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
                      Belum ada data mutasi
                    </div>
                  ) : (
                    <div className="h-[240px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={mutationChartData.filter((d) => d.jumlah > 0)}
                            dataKey="jumlah"
                            nameKey="name"
                            innerRadius={45}
                            outerRadius={76}
                            paddingAngle={2}
                          >
                            {['#1e293b', '#16a34a', '#d97706', '#dc2626'].map((color, i) => (
                              <Cell key={i} fill={color} />
                            ))}
                          </Pie>
                          <RechartsTooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              {/* Recap Table per Church */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Rekapitulasi Statistik per Gereja</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Menampilkan {filteredChurches.length} jemaat sesuai filter aktif</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportStatistikFile({
                          format: 'excel',
                          reportType: 'rekap_gereja',
                          title: appSettings.title,
                          filterSummary: filterSummaryText,
                          churches: filteredChurches,
                          families: scopeFamilies,
                          members: scopeMembers,
                          officials: scopeOfficials,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0"
                    >
                      <FileSpreadsheet size={14} /> Excel
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportStatistikFile({
                          format: 'word',
                          reportType: 'rekap_gereja',
                          title: appSettings.title,
                          filterSummary: filterSummaryText,
                          churches: filteredChurches,
                          families: scopeFamilies,
                          members: scopeMembers,
                          officials: scopeOfficials,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0"
                    >
                      <FileText size={14} /> Word
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportStatistikFile({
                          format: 'print',
                          reportType: 'rekap_gereja',
                          title: appSettings.title,
                          filterSummary: filterSummaryText,
                          churches: filteredChurches,
                          families: scopeFamilies,
                          members: scopeMembers,
                          officials: scopeOfficials,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <Printer size={14} /> Cetak / PDF
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-[420px] custom-scrollbar">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-[11px] text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Gereja</th>
                        <th className="px-3 py-3 font-semibold text-right">KK</th>
                        <th className="px-3 py-3 font-semibold text-right">Jiwa</th>
                        <th className="px-3 py-3 font-semibold text-right">L / P</th>
                        <th className="px-3 py-3 font-semibold text-right">ASM</th>
                        <th className="px-3 py-3 font-semibold text-right">Pemuda</th>
                        <th className="px-3 py-3 font-semibold text-right">Bapak</th>
                        <th className="px-3 py-3 font-semibold text-right">Ibu</th>
                        <th className="px-3 py-3 font-semibold text-right">Lansia</th>
                        <th className="px-3 py-3 font-semibold text-right">Baptis / Sidi</th>
                        <th className="px-3 py-3 font-semibold text-right">Pdt / Pnt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredChurches.map((c) => {
                        const cFam = scopeFamilies.filter((f) => f.gerejaId === c.id).length;
                        const cMem = scopeActiveMembers.filter((m) => m.gerejaId === c.id);
                        const cOff = scopeOfficials.filter((o) => o.gerejaId === c.id && o.statusPelayanan === 'Aktif');
                        const pdt = cOff.filter((o) => o.jabatan === 'Pendeta').length;
                        const pnt = cOff.filter((o) => o.jabatan === 'Penatua').length;
                        return (
                          <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{c.nama}</div>
                              <div className="text-[11px] text-slate-500">{c.resort} · {c.wilayah || '-'}</div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">{cFam}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">{cMem.length}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {cMem.filter((m) => m.jenisKelamin === 'Laki-laki').length}/{cMem.filter((m) => m.jenisKelamin === 'Perempuan').length}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{cMem.filter((m) => m.kategori === 'ASM').length}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{cMem.filter((m) => m.kategori === 'Pemuda').length}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{cMem.filter((m) => m.kategori === 'Bapak').length}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{cMem.filter((m) => m.kategori === 'Ibu').length}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{cMem.filter((m) => m.kategori === 'Lansia').length}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {cMem.filter((m) => m.statusBaptis === 'Sudah').length}/{cMem.filter((m) => m.statusSidi === 'Sudah').length}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">{pdt}/{pnt}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ===================== SUBTAB 2: ANGGOTA & KK ===================== */}
          {subTab === 'anggota' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                  <button
                    type="button"
                    onClick={() => setDataViewMode('anggota')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      dataViewMode === 'anggota' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Daftar Anggota ({filteredMembers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDataViewMode('kk')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      dataViewMode === 'kk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Kartu Keluarga ({filteredFamilies.length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openAddFamily}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                  >
                    <Home size={14} /> Tambah KK
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddMember()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus size={14} /> Tambah Anggota
                  </button>
                </div>
              </div>

              {dataViewMode === 'anggota' ? (
                filteredMembers.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <Users className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">Belum ada data anggota jemaat</p>
                    <p className="text-xs text-slate-500">Tambahkan anggota secara manual, pindai KK/KTP otomatis, atau bagikan link pengisian kepada jemaat.</p>
                    <div className="flex justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSubTab('scan')}
                        className="px-4 py-2 rounded-lg bg-gold-600 text-white text-xs font-semibold hover:bg-gold-700"
                      >
                        Scan KK / KTP
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddMember()}
                        className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      >
                        Input Manual
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[60vh] custom-scrollbar">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-[11px] text-slate-600">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Nama & NIK</th>
                          <th className="px-3 py-3 font-semibold">Gereja</th>
                          <th className="px-3 py-3 font-semibold">L/P · Usia</th>
                          <th className="px-3 py-3 font-semibold">Kategori</th>
                          <th className="px-3 py-3 font-semibold">Baptis / Sidi</th>
                          <th className="px-3 py-3 font-semibold">Pekerjaan & Pendidikan</th>
                          <th className="px-3 py-3 font-semibold">Keaktifan / Mutasi</th>
                          <th className="px-3 py-3 font-semibold text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredMembers.slice(0, 300).map((m) => {
                          const c = churchMap.get(m.gerejaId);
                          const f = m.familyId ? familyMap.get(m.familyId) : undefined;
                          const age = calculateAge(m.tanggalLahir);
                          return (
                            <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-2.5">
                                <div className="font-semibold text-slate-900">{m.namaLengkap}</div>
                                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                  {m.nik || 'NIK belum diisi'} {f?.noKK ? `· KK ${f.noKK.slice(-4)}` : ''}
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="text-slate-800">{c?.nama || '-'}</div>
                                <div className="text-[11px] text-slate-500">{m.hubunganKeluarga || '-'}</div>
                              </td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {m.jenisKelamin === 'Perempuan' ? 'P' : 'L'} · {age !== null ? `${age} thn` : '-'}
                              </td>
                              <td className="px-3 py-2.5 text-slate-800 font-medium">{m.kategori}</td>
                              <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                                Baptis: {m.statusBaptis} · Sidi: {m.statusSidi}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="text-slate-800">{m.pekerjaan || '-'}</div>
                                <div className="text-[11px] text-slate-500">{m.pendidikan || '-'} · {m.statusPerkawinan}</div>
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <div className={`font-semibold ${m.statusKeaktifan === 'Aktif' ? 'text-emerald-700' : m.statusKeaktifan === 'Meninggal' ? 'text-red-700' : 'text-amber-700'}`}>
                                  {m.statusKeaktifan}
                                </div>
                                <div className="text-[11px] text-slate-500">Mutasi: {m.statusMutasi}</div>
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openEditMember(m)}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                                  title="Edit anggota"
                                >
                                  <Edit size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ type: 'member', id: m.id, label: m.namaLengkap })}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                                  title="Hapus anggota"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {filteredMembers.length > 300 && (
                      <div className="p-3 text-center text-xs text-slate-500 border-t border-slate-100">
                        Menampilkan 300 dari {filteredMembers.length} anggota. Gunakan pencarian atau filter gereja untuk mempersempit.
                      </div>
                    )}
                  </div>
                )
              ) : filteredFamilies.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <Home className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">Belum ada data Kartu Keluarga</p>
                  <button
                    type="button"
                    onClick={() => setSubTab('scan')}
                    className="px-4 py-2 rounded-lg bg-gold-600 text-white text-xs font-semibold hover:bg-gold-700"
                  >
                    Scan KK Pertama
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[60vh] custom-scrollbar">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-[11px] text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Kepala Keluarga & No. KK</th>
                        <th className="px-3 py-3 font-semibold">Gereja</th>
                        <th className="px-3 py-3 font-semibold">Alamat Lengkap</th>
                        <th className="px-3 py-3 font-semibold text-right">Anggota</th>
                        <th className="px-3 py-3 font-semibold">Sumber</th>
                        <th className="px-3 py-3 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredFamilies.map((f) => {
                        const c = churchMap.get(f.gerejaId);
                        const count = members.filter((m) => m.familyId === f.id).length;
                        const addr = [f.alamat, f.rtRw ? `RT/RW ${f.rtRw}` : '', f.kelurahan, f.kecamatan, f.kabupaten]
                          .filter(Boolean)
                          .join(', ');
                        return (
                          <tr key={f.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-2.5">
                              <button
                                type="button"
                                onClick={() => setSelectedFamilyDetail(f)}
                                className="font-semibold text-slate-900 hover:text-gold-700 text-left"
                              >
                                {f.kepalaKeluarga}
                              </button>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                {f.noKK || 'No. KK belum diisi'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">{c?.nama || '-'}</td>
                            <td className="px-3 py-2.5 text-slate-600 max-w-xs truncate">{addr || '-'}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">{count}</td>
                            <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                              {f.source === 'public_form' ? 'Link Jemaat' : 'Admin Pusat'}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedFamilyDetail(f)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 border border-slate-200 rounded hover:bg-slate-100 mr-1"
                              >
                                Detail
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditFamily(f)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                              >
                                <Edit size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'family', id: f.id, label: f.kepalaKeluarga })}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ===================== SUBTAB 3: SCAN KK & KTP ===================== */}
          {subTab === 'scan' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Pilih Gereja / Jemaat Tujuan Penyimpanan
                  </label>
                  <select
                    value={scanGerejaId}
                    onChange={(e) => setScanGerejaId(e.target.value)}
                    className="w-full sm:max-w-md px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-gold-500/30"
                  >
                    <option value="">-- Pilih Gereja / Jemaat --</option>
                    {realChurches.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nama} ({c.resort})
                      </option>
                    ))}
                  </select>
                </div>
                {scanGerejaId && (
                  <div className="text-xs text-slate-500">
                    Wilayah: {churchMap.get(scanGerejaId)?.wilayah || '-'} · Resort: {churchMap.get(scanGerejaId)?.resort || '-'}
                  </div>
                )}
              </div>

              <DocumentScannerPanel
                gerejaId={scanGerejaId}
                gerejaNama={churchMap.get(scanGerejaId)?.nama}
                source="admin"
                onSaved={(summary) => {
                  notify('success', `Tersimpan ${summary.memberCount} anggota dari ${summary.kepalaKeluarga}.`);
                }}
              />
            </div>
          )}

          {/* ===================== SUBTAB 4: PENDETA & PENATUA ===================== */}
          {subTab === 'pelayan' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Data Pendeta, Penatua & Jadwal Pensiun ({filteredOfficials.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tanggal pensiun dihitung otomatis pada usia 65 tahun sejak tanggal lahir (dapat disesuaikan manual jika diperlukan).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportStatistikFile({
                        format: 'excel',
                        reportType: 'pensiun',
                        title: appSettings.title,
                        filterSummary: filterSummaryText,
                        churches: filteredChurches,
                        families,
                        members,
                        officials: filteredOfficials,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet size={14} /> Excel
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportStatistikFile({
                        format: 'print',
                        reportType: 'pensiun',
                        title: appSettings.title,
                        filterSummary: filterSummaryText,
                        churches: filteredChurches,
                        families,
                        members,
                        officials: filteredOfficials,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                  >
                    <Printer size={14} /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={openAddOfficial}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus size={14} /> Tambah Pelayan
                  </button>
                </div>
              </div>

              {filteredOfficials.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <UserCheck className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">Belum ada data Pendeta atau Penatua</p>
                  <p className="text-xs text-slate-500">Catat tanggal lahir dan tahbisan agar jadwal pensiun usia 65 tahun terhitung otomatis.</p>
                  <button
                    type="button"
                    onClick={openAddOfficial}
                    className="px-4 py-2 rounded-lg bg-gold-600 text-white text-xs font-semibold hover:bg-gold-700"
                  >
                    Tambah Data Pertama
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[60vh] custom-scrollbar">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-[11px] text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Nama & Jabatan</th>
                        <th className="px-3 py-3 font-semibold">Gereja / Resort</th>
                        <th className="px-3 py-3 font-semibold">Tgl Lahir · Usia</th>
                        <th className="px-3 py-3 font-semibold">Tgl Tahbisan</th>
                        <th className="px-3 py-3 font-semibold">Tanggal Pensiun (65 thn)</th>
                        <th className="px-3 py-3 font-semibold">Sisa Waktu & Status</th>
                        <th className="px-3 py-3 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOfficials.map((o) => {
                        const c = churchMap.get(o.gerejaId);
                        const info = getRetirementInfo(o);
                        const fullName = [o.namaLengkap, o.gelar].filter(Boolean).join(', ');
                        const waNum = formatWaNumber(o.noHp);
                        return (
                          <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{fullName}</div>
                              <div className="text-[11px] text-slate-500">
                                {o.jabatan} · {o.jenisKelamin}
                                {o.noHp ? ` · ${o.noHp}` : ''}
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="text-slate-800">{c?.nama || '-'}</div>
                              <div className="text-[11px] text-slate-500">{c?.resort || '-'}</div>
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {formatTanggalID(o.tanggalLahir)} · {info.age ?? '-'} thn
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {formatTanggalID(o.tanggalTahbisan)}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                              {formatTanggalID(o.tanggalPensiun)}
                              {o.pensiunManualOverride && (
                                <span className="ml-1 text-[10px] font-sans font-normal text-slate-500">(manual)</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className={`font-semibold ${info.statusKey === 'urgent' || info.statusKey === 'retired' ? 'text-red-700' : info.statusKey === 'approaching' ? 'text-amber-700' : 'text-emerald-700'}`}>
                                {info.label}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500">{info.countdownText}</div>
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {waNum && (
                                <a
                                  href={`https://wa.me/${waNum}?text=${encodeURIComponent(`Syalom ${fullName}, kami dari Kantor Pusat GKLI menyampaikan salam dan konfirmasi data pelayanan (${o.jabatan}) dengan estimasi pensiun pada ${formatTanggalID(o.tanggalPensiun)}. Tuhan Yesus memberkati.`)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex p-1.5 text-emerald-600 hover:bg-emerald-50 rounded"
                                  title="Kirim WhatsApp"
                                >
                                  <MessageCircle size={14} />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditOfficial(o)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                                title="Edit"
                              >
                                <Edit size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'official', id: o.id, label: fullName })}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                                title="Hapus"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ===================== SUBTAB 5: LINK & EKSPOR ===================== */}
          {subTab === 'link_ekspor' && (
            <div className="space-y-6">
              {/* Public Links */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Link Umum Pengisian Statistik</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Satu link untuk semua jemaat. Pengisi memilih gerejanya sendiri, dapat memindai KK/KTP, dan data langsung masuk aktif ke pusat.
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-700 break-all">
                    {buildStatistikUrl()}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(buildStatistikUrl(), 'umum')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-semibold"
                    >
                      {copiedKey === 'umum' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedKey === 'umum' ? 'Tersalin' : 'Salin Link Umum'}
                    </button>
                    <a
                      href={buildStatistikUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                    >
                      <ExternalLink size={14} />
                      Buka Form
                    </a>
                  </div>

                  {/* Export Reports Card inside left column */}
                  <div className="pt-5 border-t border-slate-100 space-y-3">
                    <h4 className="text-sm font-bold text-slate-900">Pusat Ekspor Laporan</h4>
                    <p className="text-xs text-slate-500">
                      Mengikuti filter Wilayah / Resort / Gereja yang sedang dipilih ({filterSummaryText}).
                    </p>
                    <div className="space-y-2.5">
                      {[
                        { type: 'rekap_gereja' as const, label: 'Rekap Statistik per Gereja' },
                        { type: 'anggota' as const, label: 'Daftar Lengkap Anggota Jemaat' },
                        { type: 'kk' as const, label: 'Daftar Kartu Keluarga (KK)' },
                        { type: 'pensiun' as const, label: 'Jadwal Pensiun Pendeta & Penatua' },
                      ].map((rep) => (
                        <div key={rep.type} className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                          <span className="text-xs font-semibold text-slate-800">{rep.label}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                exportStatistikFile({
                                  format: 'excel',
                                  reportType: rep.type,
                                  title: appSettings.title,
                                  filterSummary: filterSummaryText,
                                  churches: filteredChurches,
                                  families: filteredFamilies,
                                  members: filteredMembers,
                                  officials: filteredOfficials,
                                })
                              }
                              className="px-2 py-1 rounded border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                            >
                              XLS
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                exportStatistikFile({
                                  format: 'word',
                                  reportType: rep.type,
                                  title: appSettings.title,
                                  filterSummary: filterSummaryText,
                                  churches: filteredChurches,
                                  families: filteredFamilies,
                                  members: filteredMembers,
                                  officials: filteredOfficials,
                                })
                              }
                              className="px-2 py-1 rounded border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-[11px] font-semibold"
                            >
                              DOC
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                exportStatistikFile({
                                  format: 'print',
                                  reportType: rep.type,
                                  title: appSettings.title,
                                  filterSummary: filterSummaryText,
                                  churches: filteredChurches,
                                  families: filteredFamilies,
                                  members: filteredMembers,
                                  officials: filteredOfficials,
                                })
                              }
                              className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                            >
                              PDF
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Unique Link per Church */}
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                  <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Link Unik per Gereja</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Nama gereja langsung terkunci otomatis saat link dibuka oleh majelis/jemaat lokal.
                      </p>
                    </div>
                    <div className="relative w-full sm:w-60">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={linkSearch}
                        onChange={(e) => setLinkSearch(e.target.value)}
                        placeholder="Cari gereja / resort..."
                        className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30"
                      />
                    </div>
                  </div>
                  <div className="overflow-y-auto max-h-[460px] divide-y divide-slate-100 custom-scrollbar">
                    {realChurches
                      .filter((c) => {
                        const q = linkSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          (c.nama || '').toLowerCase().includes(q) ||
                          (c.resort || '').toLowerCase().includes(q) ||
                          (c.wilayah || '').toLowerCase().includes(q)
                        );
                      })
                      .map((c) => {
                        const url = buildStatistikUrl(c.id);
                        const waTarget = formatWaNumber(c.waPendeta || c.wa);
                        const waMsg = `Syalom Majelis Jemaat ${c.nama} (Resort ${c.resort}). Mohon bantuan pengisian Database Statistik Jemaat (bisa langsung foto/scan KK & KTP serta data Pendeta/Penatua) melalui link khusus gereja kita:\n${url}\nData akan langsung terintegrasi ke Kantor Pusat GKLI. Tuhan Yesus memberkati.`;
                        return (
                          <div key={c.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50">
                            <div>
                              <div className="text-xs font-semibold text-slate-900">{c.nama}</div>
                              <div className="text-[11px] text-slate-500">{c.resort} · {c.wilayah || '-'}</div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => copyText(url, c.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                              >
                                {copiedKey === c.id ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                                {copiedKey === c.id ? 'Tersalin' : 'Salin'}
                              </button>
                              <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                              >
                                <ExternalLink size={12} />
                                Buka
                              </a>
                              {waTarget && (
                                <a
                                  href={`https://wa.me/${waTarget}?text=${encodeURIComponent(waMsg)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                                >
                                  <MessageCircle size={12} />
                                  Kirim WA
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================== MODALS ===================== */}

      {/* Member Modal */}
      {showMemberModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {memberForm.id ? 'Edit Data Anggota Jemaat' : 'Tambah Anggota Jemaat'}
              </h3>
              <button type="button" onClick={() => setShowMemberModal(false)} className="text-slate-400 hover:text-slate-700">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveMember} className="overflow-y-auto p-6 space-y-4 custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gereja *</label>
                  <select
                    required
                    value={memberForm.gerejaId}
                    onChange={(e) => setMemberForm((p) => ({ ...p, gerejaId: e.target.value, familyId: '' }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  >
                    <option value="">-- Pilih Gereja --</option>
                    {realChurches.map((c) => (
                      <option key={c.id} value={c.id}>{c.nama}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kartu Keluarga (Opsional)</label>
                  <select
                    value={memberForm.familyId}
                    onChange={(e) => setMemberForm((p) => ({ ...p, familyId: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  >
                    <option value="">Tidak ditautkan</option>
                    {families
                      .filter((f) => f.gerejaId === memberForm.gerejaId)
                      .map((f) => (
                        <option key={f.id} value={f.id}>{f.kepalaKeluarga} ({f.noKK || 'Tanpa No.KK'})</option>
                      ))}
                  </select>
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
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Hubungan Keluarga</label>
                  <input
                    type="text"
                    value={memberForm.hubunganKeluarga}
                    onChange={(e) => setMemberForm((p) => ({ ...p, hubunganKeluarga: e.target.value }))}
                    placeholder="Kepala Keluarga / Istri / Anak"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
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
                    list="member-edu-options"
                    type="text"
                    value={memberForm.pendidikan}
                    onChange={(e) => setMemberForm((p) => ({ ...p, pendidikan: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                  <datalist id="member-edu-options">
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
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tgl Baptis</label>
                  <input
                    type="date"
                    value={memberForm.tanggalBaptis}
                    onChange={(e) => setMemberForm((p) => ({ ...p, tanggalBaptis: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                  />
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
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tgl Sidi</label>
                  <input
                    type="date"
                    value={memberForm.tanggalSidi}
                    onChange={(e) => setMemberForm((p) => ({ ...p, tanggalSidi: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                  />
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
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tgl Mutasi</label>
                  <input
                    type="date"
                    value={memberForm.tanggalMutasi}
                    onChange={(e) => setMemberForm((p) => ({ ...p, tanggalMutasi: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                  />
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
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alamat Lengkap</label>
                  <input
                    type="text"
                    value={memberForm.alamat}
                    onChange={(e) => setMemberForm((p) => ({ ...p, alamat: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan Mutasi / Keterangan</label>
                  <input
                    type="text"
                    value={memberForm.catatanMutasi}
                    onChange={(e) => setMemberForm((p) => ({ ...p, catatanMutasi: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowMemberModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Anggota'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Family Modal */}
      {showFamilyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {familyForm.id ? 'Edit Kartu Keluarga' : 'Tambah Kartu Keluarga'}
              </h3>
              <button type="button" onClick={() => setShowFamilyModal(false)} className="text-slate-400 hover:text-slate-700">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveFamily} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gereja *</label>
                  <select
                    required
                    value={familyForm.gerejaId}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, gerejaId: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  >
                    <option value="">-- Pilih Gereja --</option>
                    {realChurches.map((c) => <option key={c.id} value={c.id}>{c.nama}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nomor KK (16 digit)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={familyForm.noKK}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, noKK: normalizeDigits(e.target.value, 16) }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kepala Keluarga *</label>
                  <input
                    type="text"
                    required
                    value={familyForm.kepalaKeluarga}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, kepalaKeluarga: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alamat Jalan / Dusun</label>
                  <input
                    type="text"
                    value={familyForm.alamat}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, alamat: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">RT / RW</label>
                  <input
                    type="text"
                    value={familyForm.rtRw}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, rtRw: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Desa / Kelurahan</label>
                  <input
                    type="text"
                    value={familyForm.kelurahan}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, kelurahan: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kecamatan</label>
                  <input
                    type="text"
                    value={familyForm.kecamatan}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, kecamatan: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kabupaten / Kota</label>
                  <input
                    type="text"
                    value={familyForm.kabupaten}
                    onChange={(e) => setFamilyForm((p) => ({ ...p, kabupaten: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setShowFamilyModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700">
                  Batal
                </button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-bold disabled:opacity-50">
                  {isSubmitting ? 'Menyimpan...' : 'Simpan KK'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official (Pendeta & Penatua) Modal */}
      {showOfficialModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {officialForm.id ? 'Edit Data Pendeta / Penatua' : 'Tambah Pendeta / Penatua'}
              </h3>
              <button type="button" onClick={() => setShowOfficialModal(false)} className="text-slate-400 hover:text-slate-700">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveOfficial} className="overflow-y-auto p-6 space-y-4 custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gereja Tempat Melayani *</label>
                  <select
                    required
                    value={officialForm.gerejaId}
                    onChange={(e) => setOfficialForm((p) => ({ ...p, gerejaId: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  >
                    <option value="">-- Pilih Gereja --</option>
                    {realChurches.map((c) => <option key={c.id} value={c.id}>{c.nama} ({c.resort})</option>)}
                  </select>
                </div>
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
                    placeholder="cth: Pdt. Johannes Siregar"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gelar (Opsional)</label>
                  <input
                    type="text"
                    value={officialForm.gelar}
                    onChange={(e) => setOfficialForm((p) => ({ ...p, gelar: e.target.value }))}
                    placeholder="cth: S.Th / M.Div"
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
                    onChange={(e) => updateOfficialDobOrAge(e.target.value, officialForm.usiaPensiun, officialForm.pensiunManualOverride)}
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

                {/* Retirement calculation box */}
                <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">Kalkulasi Tanggal Pensiun</span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={officialForm.pensiunManualOverride}
                        onChange={(e) => updateOfficialDobOrAge(officialForm.tanggalLahir, officialForm.usiaPensiun, e.target.checked)}
                      />
                      Ubah tanggal manual
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Usia Pensiun (Standar 65 thn)</label>
                      <input
                        type="number"
                        min={40}
                        max={90}
                        value={officialForm.usiaPensiun}
                        onChange={(e) => updateOfficialDobOrAge(officialForm.tanggalLahir, Number(e.target.value) || 65, officialForm.pensiunManualOverride)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Tanggal Pensiun</label>
                      <input
                        type="date"
                        required
                        readOnly={!officialForm.pensiunManualOverride}
                        value={officialForm.tanggalPensiun}
                        onChange={(e) => setOfficialForm((p) => ({ ...p, tanggalPensiun: e.target.value }))}
                        className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums ${officialForm.pensiunManualOverride ? 'bg-white' : 'bg-slate-100 text-slate-700'}`}
                      />
                    </div>
                  </div>
                  {officialForm.tanggalLahir && (
                    <div className="text-[11px] text-slate-600">
                      Estimasi saat ini: {getRetirementInfo(officialForm).label} · {getRetirementInfo(officialForm).countdownText}
                    </div>
                  )}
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
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan</label>
                  <input
                    type="text"
                    value={officialForm.catatan}
                    onChange={(e) => setOfficialForm((p) => ({ ...p, catatan: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setShowOfficialModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700">
                  Batal
                </button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-bold disabled:opacity-50">
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Data Pelayan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Family Detail Modal */}
      {selectedFamilyDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">KK: {selectedFamilyDetail.kepalaKeluarga}</h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  No. KK: {selectedFamilyDetail.noKK || '-'} · {churchMap.get(selectedFamilyDetail.gerejaId)?.nama || '-'}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedFamilyDetail(null)} className="text-slate-400 hover:text-slate-700">
                <X size={20} />
              </button>
            </div>
            <div className="overflow-y-auto p-6 space-y-4 custom-scrollbar">
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                Alamat: {[selectedFamilyDetail.alamat, selectedFamilyDetail.rtRw ? `RT/RW ${selectedFamilyDetail.rtRw}` : '', selectedFamilyDetail.kelurahan, selectedFamilyDetail.kecamatan, selectedFamilyDetail.kabupaten, selectedFamilyDetail.provinsi].filter(Boolean).join(', ') || '-'}
              </div>
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800">Anggota dalam Kartu Keluarga</h4>
                <button
                  type="button"
                  onClick={() => openAddMember(selectedFamilyDetail)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gold-600 text-white text-xs font-semibold hover:bg-gold-700"
                >
                  <Plus size={13} /> Tambah Anggota
                </button>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {members.filter((m) => m.familyId === selectedFamilyDetail.id).length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">Belum ada anggota tertaut ke KK ini.</div>
                ) : (
                  members
                    .filter((m) => m.familyId === selectedFamilyDetail.id)
                    .map((m) => (
                      <div key={m.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">{m.namaLengkap}</div>
                          <div className="text-[11px] text-slate-500">
                            {m.hubunganKeluarga || '-'} · {m.kategori} · {m.jenisKelamin} · Baptis: {m.statusBaptis} · Sidi: {m.statusSidi}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditMember(m)}
                          className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-semibold"
                        >
                          Edit
                        </button>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Konfirmasi Hapus</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Yakin ingin menghapus data <b>{deleteTarget.label}</b> dari database pusat? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {isSubmitting ? 'Menghapus...' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StatistikJemaat;

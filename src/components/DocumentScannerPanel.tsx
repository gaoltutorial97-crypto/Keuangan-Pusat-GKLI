import React, { useRef, useState } from 'react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ScanLine,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { db } from '../firebase';
import {
  ActiveStatus,
  BaptisSidiStatus,
  MaritalStatus,
  MemberCategory,
  MutationStatus,
  ScannedDocumentResult,
  ScannedMemberDraft,
} from '../types';
import {
  EDUCATION_OPTIONS,
  MEMBER_CATEGORIES,
  OperationType,
  compressImageForScan,
  handleFirestoreError,
  normalizeDigits,
  suggestCategory,
} from '../statistikUtils';

interface DocumentScannerPanelProps {
  gerejaId: string;
  gerejaNama?: string;
  source: 'admin' | 'public_form';
  onSaved?: (summary: { familyCount: number; memberCount: number; kepalaKeluarga: string }) => void;
}

const emptyMemberDraft = (defaultAlamat = ''): ScannedMemberDraft => ({
  nik: '',
  namaLengkap: '',
  jenisKelamin: 'Laki-laki',
  tempatLahir: '',
  tanggalLahir: '',
  hubunganKeluarga: 'Anak',
  agama: 'Kristen',
  statusPerkawinan: 'Belum Kawin',
  pendidikan: '',
  pekerjaan: '',
  statusBaptis: 'Sudah',
  tanggalBaptis: '',
  statusSidi: 'Belum',
  tanggalSidi: '',
  kategori: 'Pemuda',
  statusKeaktifan: 'Aktif',
  statusMutasi: 'Tetap',
  tanggalMutasi: '',
  catatanMutasi: '',
  alamat: defaultAlamat,
  noHp: '',
});

const DocumentScannerPanel: React.FC<DocumentScannerPanelProps> = ({
  gerejaId,
  gerejaNama,
  source,
  onSaved,
}) => {
  const [docType, setDocType] = useState<'kk' | 'ktp'>('kk');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [scanResult, setScanResult] = useState<ScannedDocumentResult | null>(null);
  const [saveAsFamily, setSaveAsFamily] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const resetScanner = () => {
    setPreviewUrl('');
    setScanResult(null);
    setErrorMsg('');
    setSuccessMsg('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    setSuccessMsg('');
    setScanResult(null);

    try {
      const compressed = await compressImageForScan(file);
      setPreviewUrl(compressed.previewUrl);
      setIsScanning(true);

      const response = await fetch('/api/scan-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docType,
          mimeType: compressed.mimeType,
          imageBase64: compressed.base64,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || `Pemindaian gagal (kode ${response.status}).`);
      }

      setScanResult({
        docType,
        family: data.family,
        members: Array.isArray(data.members) ? data.members : [],
        confidenceNote: data.confidenceNote,
      });
      setSaveAsFamily(docType === 'kk' || Boolean(data.family?.noKK));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto dokumen. Silakan coba lagi.');
    } finally {
      setIsScanning(false);
    }
  };

  const updateFamilyField = (field: keyof ScannedDocumentResult['family'], value: string) => {
    setScanResult((prev) => {
      if (!prev) return prev;
      const nextVal = field === 'noKK' ? normalizeDigits(value, 16) : value;
      return {
        ...prev,
        family: {
          ...prev.family,
          [field]: nextVal,
        },
      };
    });
  };

  const updateMemberField = (
    idx: number,
    field: keyof ScannedMemberDraft,
    value: string
  ) => {
    setScanResult((prev) => {
      if (!prev) return prev;
      const nextMembers = [...prev.members];
      const current = { ...nextMembers[idx] };

      if (field === 'nik') {
        current.nik = normalizeDigits(value, 16);
      } else {
        (current as any)[field] = value;
      }

      if (field === 'tanggalLahir' || field === 'jenisKelamin' || field === 'statusPerkawinan') {
        current.kategori = suggestCategory(
          current.tanggalLahir,
          current.jenisKelamin,
          current.statusPerkawinan
        );
      }

      nextMembers[idx] = current;
      return { ...prev, members: nextMembers };
    });
  };

  const handleAddMemberRow = () => {
    setScanResult((prev) => {
      if (!prev) return prev;
      const fullAddr = [
        prev.family.alamat,
        prev.family.rtRw ? `RT/RW ${prev.family.rtRw}` : '',
        prev.family.kelurahan,
        prev.family.kecamatan,
        prev.family.kabupaten,
        prev.family.provinsi,
      ]
        .filter(Boolean)
        .join(', ');
      return {
        ...prev,
        members: [...prev.members, emptyMemberDraft(fullAddr)],
      };
    });
  };

  const handleRemoveMemberRow = (idx: number) => {
    setScanResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        members: prev.members.filter((_, i) => i !== idx),
      };
    });
  };

  const handleSaveScannedData = async () => {
    if (!gerejaId) {
      setErrorMsg('Silakan pilih gereja / jemaat terlebih dahulu sebelum menyimpan.');
      return;
    }
    if (!scanResult || scanResult.members.length === 0) {
      setErrorMsg('Belum ada data anggota yang dapat disimpan.');
      return;
    }

    const validMembers = scanResult.members.filter((m) => m.namaLengkap.trim().length > 0);
    if (validMembers.length === 0) {
      setErrorMsg('Minimal satu anggota harus memiliki nama lengkap.');
      return;
    }

    const noKKClean = normalizeDigits(scanResult.family.noKK, 16);
    if (noKKClean && noKKClean.length !== 16) {
      setErrorMsg('Nomor KK harus berisi tepat 16 digit angka atau dikosongkan.');
      return;
    }

    for (let i = 0; i < validMembers.length; i += 1) {
      const m = validMembers[i];
      const nikClean = normalizeDigits(m.nik, 16);
      if (nikClean && nikClean.length !== 16) {
        setErrorMsg(`NIK anggota "${m.namaLengkap}" harus berisi tepat 16 digit angka atau dikosongkan.`);
        return;
      }
      if (m.tanggalLahir && !/^\d{4}-\d{2}-\d{2}$/.test(m.tanggalLahir)) {
        setErrorMsg(`Format tanggal lahir "${m.namaLengkap}" harus YYYY-MM-DD.`);
        return;
      }
    }

    setIsSaving(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const batch = writeBatch(db);
      let familyId = '';
      let familyCount = 0;
      const kepalaNama = (scanResult.family.kepalaKeluarga || validMembers[0].namaLengkap).trim().slice(0, 200);

      if (saveAsFamily) {
        const famRef = doc(collection(db, 'families'));
        familyId = famRef.id;
        familyCount = 1;
        batch.set(famRef, {
          gerejaId,
          noKK: noKKClean,
          kepalaKeluarga: kepalaNama,
          alamat: (scanResult.family.alamat || '').trim().slice(0, 500),
          rtRw: (scanResult.family.rtRw || '').trim().slice(0, 30),
          kelurahan: (scanResult.family.kelurahan || '').trim().slice(0, 120),
          kecamatan: (scanResult.family.kecamatan || '').trim().slice(0, 120),
          kabupaten: (scanResult.family.kabupaten || '').trim().slice(0, 120),
          provinsi: (scanResult.family.provinsi || '').trim().slice(0, 120),
          kodePos: (scanResult.family.kodePos || '').replace(/[^0-9]/g, '').slice(0, 12),
          source,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const fullAddress = [
        scanResult.family.alamat,
        scanResult.family.rtRw ? `RT/RW ${scanResult.family.rtRw}` : '',
        scanResult.family.kelurahan,
        scanResult.family.kecamatan,
        scanResult.family.kabupaten,
        scanResult.family.provinsi,
      ]
        .filter(Boolean)
        .join(', ')
        .slice(0, 500);

      validMembers.forEach((m) => {
        const memRef = doc(collection(db, 'members'));
        batch.set(memRef, {
          gerejaId,
          familyId,
          nik: normalizeDigits(m.nik, 16),
          namaLengkap: m.namaLengkap.trim().slice(0, 200),
          jenisKelamin: m.jenisKelamin,
          tempatLahir: (m.tempatLahir || '').trim().slice(0, 120),
          tanggalLahir: /^\d{4}-\d{2}-\d{2}$/.test(m.tanggalLahir || '') ? m.tanggalLahir : '',
          hubunganKeluarga: (m.hubunganKeluarga || '').trim().slice(0, 80),
          agama: (m.agama || 'Kristen').trim().slice(0, 60),
          statusPerkawinan: m.statusPerkawinan,
          pendidikan: (m.pendidikan || '').trim().slice(0, 100),
          pekerjaan: (m.pekerjaan || '').trim().slice(0, 150),
          statusBaptis: m.statusBaptis,
          tanggalBaptis: /^\d{4}-\d{2}-\d{2}$/.test(m.tanggalBaptis || '') ? m.tanggalBaptis : '',
          statusSidi: m.statusSidi,
          tanggalSidi: /^\d{4}-\d{2}-\d{2}$/.test(m.tanggalSidi || '') ? m.tanggalSidi : '',
          kategori: m.kategori,
          statusKeaktifan: m.statusKeaktifan,
          statusMutasi: m.statusMutasi,
          tanggalMutasi: /^\d{4}-\d{2}-\d{2}$/.test(m.tanggalMutasi || '') ? m.tanggalMutasi : '',
          catatanMutasi: (m.catatanMutasi || '').trim().slice(0, 500),
          alamat: (m.alamat || fullAddress).trim().slice(0, 500),
          noHp: (m.noHp || '').trim().slice(0, 30),
          source,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();

      const msg = saveAsFamily
        ? `Berhasil menyimpan 1 Kartu Keluarga (${kepalaNama}) beserta ${validMembers.length} anggota ke database pusat.`
        : `Berhasil menyimpan ${validMembers.length} anggota ke database pusat.`;
      setSuccessMsg(msg);
      setScanResult(null);
      setPreviewUrl('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';

      if (onSaved) {
        onSaved({ familyCount, memberCount: validMembers.length, kepalaKeluarga: kepalaNama });
      }
    } catch (err: any) {
      if (err?.code === 'permission-denied') {
        try {
          handleFirestoreError(err, OperationType.CREATE, 'families/members');
        } catch (wrapped: any) {
          setErrorMsg('Izin penyimpanan ditolak. Pastikan gereja yang dipilih valid dan aturan database sudah aktif.');
          console.error(wrapped);
        }
      } else {
        setErrorMsg(err?.message || 'Gagal menyimpan data ke database pusat.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Document Type Switch & Upload Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">Pemindai Dokumen KK & KTP</h3>
            <p className="text-xs text-slate-500 mt-1">
              Foto dokumen dibaca otomatis dan tidak disimpan ke server. Periksa kembali hasil sebelum menekan simpan.
              {gerejaNama ? ` · Target: ${gerejaNama}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setDocType('kk');
                setSaveAsFamily(true);
                setErrorMsg('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                docType === 'kk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kartu Keluarga (KK)
            </button>
            <button
              type="button"
              onClick={() => {
                setDocType('ktp');
                setErrorMsg('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                docType === 'ktp' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              KTP
            </button>
          </div>
        </div>

        {/* Upload Zone */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center border border-dashed border-slate-300 rounded-xl p-6 bg-slate-50/70 text-center">
            <ScanLine className="w-8 h-8 text-slate-500 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-800">
              {docType === 'kk'
                ? 'Unggah atau potret Kartu Keluarga (posisi mendatar & terang)'
                : 'Unggah atau potret KTP (seluruh kartu terlihat jelas)'}
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              Format JPG, PNG, atau WebP · Maksimal 15 MB (dikompresi otomatis)
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={isScanning || !gerejaId}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Upload size={15} />
                Pilih Foto Dokumen
              </button>
              <button
                type="button"
                disabled={isScanning || !gerejaId}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Camera size={15} />
                Ambil dari Kamera
              </button>
              {(previewUrl || scanResult) && (
                <button
                  type="button"
                  disabled={isScanning || isSaving}
                  onClick={resetScanner}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw size={14} />
                  Ulangi
                </button>
              )}
            </div>
            {!gerejaId && (
              <p className="text-xs text-amber-700 mt-3 font-medium">
                Pilih gereja / jemaat terlebih dahulu untuk mengaktifkan pemindai dokumen.
              </p>
            )}
          </div>

          <div className="lg:col-span-5 border border-slate-200 rounded-xl bg-slate-50 overflow-hidden flex items-center justify-center min-h-[200px]">
            {isScanning ? (
              <div className="p-6 text-center space-y-2">
                <Loader2 className="w-7 h-7 animate-spin text-gold-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">Membaca data {docType.toUpperCase()}...</p>
                <p className="text-xs text-slate-500">Mengekstrak NIK, nama, TTL, hubungan keluarga, dan alamat.</p>
              </div>
            ) : previewUrl ? (
              <img
                src={previewUrl}
                alt={`Pratinjau ${docType.toUpperCase()}`}
                className="w-full h-full max-h-[280px] object-contain bg-white"
              />
            ) : (
              <div className="p-6 text-center text-xs text-slate-400">
                Pratinjau foto dokumen akan muncul di sini
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>

      {/* Review & Edit Extracted Data */}
      {scanResult && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h4 className="text-base font-bold text-slate-900">
                Hasil Pembacaan {scanResult.docType.toUpperCase()} ({scanResult.members.length} Anggota)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Periksa kembali angka NIK/No. KK dan lengkapi status baptis, sidi, serta kategori sebelum menyimpan.
                {scanResult.confidenceNote ? ` · ${scanResult.confidenceNote}` : ''}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={saveAsFamily}
                onChange={(e) => setSaveAsFamily(e.target.checked)}
                className="rounded border-slate-300"
              />
              Simpan sebagai Kartu Keluarga (KK)
            </label>
          </div>

          {/* Family Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nomor KK (16 digit)</label>
              <input
                type="text"
                inputMode="numeric"
                value={scanResult.family.noKK}
                onChange={(e) => updateFamilyField('noKK', e.target.value)}
                placeholder="Kosongkan jika belum ada"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kepala Keluarga</label>
              <input
                type="text"
                value={scanResult.family.kepalaKeluarga}
                onChange={(e) => updateFamilyField('kepalaKeluarga', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alamat Jalan / Dusun</label>
              <input
                type="text"
                value={scanResult.family.alamat}
                onChange={(e) => updateFamilyField('alamat', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">RT / RW</label>
              <input
                type="text"
                value={scanResult.family.rtRw}
                onChange={(e) => updateFamilyField('rtRw', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Desa / Kelurahan</label>
              <input
                type="text"
                value={scanResult.family.kelurahan}
                onChange={(e) => updateFamilyField('kelurahan', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kecamatan</label>
              <input
                type="text"
                value={scanResult.family.kecamatan}
                onChange={(e) => updateFamilyField('kecamatan', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kabupaten / Kota</label>
              <input
                type="text"
                value={scanResult.family.kabupaten}
                onChange={(e) => updateFamilyField('kabupaten', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500"
              />
            </div>
          </div>

          {/* Members Draft List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h5 className="text-sm font-bold text-slate-800">Rincian Anggota Keluarga</h5>
              <button
                type="button"
                onClick={handleAddMemberRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
              >
                <Plus size={14} />
                Tambah Baris
              </button>
            </div>

            {scanResult.members.map((m, idx) => (
              <div
                key={idx}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50/40 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                  <span className="text-xs font-bold text-slate-700">
                    Anggota {idx + 1} · {m.namaLengkap || 'Tanpa Nama'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveMemberRow(idx)}
                    className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                    title="Hapus baris"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Nama Lengkap *</label>
                    <input
                      type="text"
                      value={m.namaLengkap}
                      onChange={(e) => updateMemberField(idx, 'namaLengkap', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">NIK (16 digit)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={m.nik}
                      onChange={(e) => updateMemberField(idx, 'nik', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Jenis Kelamin</label>
                    <select
                      value={m.jenisKelamin}
                      onChange={(e) => updateMemberField(idx, 'jenisKelamin', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    >
                      <option value="Laki-laki">Laki-laki</option>
                      <option value="Perempuan">Perempuan</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Hubungan Keluarga</label>
                    <input
                      type="text"
                      value={m.hubunganKeluarga}
                      onChange={(e) => updateMemberField(idx, 'hubunganKeluarga', e.target.value)}
                      placeholder="Kepala Keluarga / Istri / Anak"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Tempat Lahir</label>
                    <input
                      type="text"
                      value={m.tempatLahir}
                      onChange={(e) => updateMemberField(idx, 'tempatLahir', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Tanggal Lahir</label>
                    <input
                      type="date"
                      value={m.tanggalLahir}
                      onChange={(e) => updateMemberField(idx, 'tanggalLahir', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Status Perkawinan</label>
                    <select
                      value={m.statusPerkawinan}
                      onChange={(e) => updateMemberField(idx, 'statusPerkawinan', e.target.value as MaritalStatus)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    >
                      <option value="Belum Kawin">Belum Kawin</option>
                      <option value="Kawin">Kawin</option>
                      <option value="Cerai Hidup">Cerai Hidup</option>
                      <option value="Cerai Mati">Cerai Mati</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Kategori Jemaat</label>
                    <select
                      value={m.kategori}
                      onChange={(e) => updateMemberField(idx, 'kategori', e.target.value as MemberCategory)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    >
                      {MEMBER_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Pendidikan Terakhir</label>
                    <input
                      list={`edu-list-${idx}`}
                      type="text"
                      value={m.pendidikan}
                      onChange={(e) => updateMemberField(idx, 'pendidikan', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                    <datalist id={`edu-list-${idx}`}>
                      {EDUCATION_OPTIONS.map((ed) => <option key={ed} value={ed} />)}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Pekerjaan</label>
                    <input
                      type="text"
                      value={m.pekerjaan}
                      onChange={(e) => updateMemberField(idx, 'pekerjaan', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Status Baptis</label>
                    <select
                      value={m.statusBaptis}
                      onChange={(e) => updateMemberField(idx, 'statusBaptis', e.target.value as BaptisSidiStatus)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    >
                      <option value="Sudah">Sudah Baptis</option>
                      <option value="Belum">Belum Baptis</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Status Sidi</label>
                    <select
                      value={m.statusSidi}
                      onChange={(e) => updateMemberField(idx, 'statusSidi', e.target.value as BaptisSidiStatus)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    >
                      <option value="Sudah">Sudah Sidi</option>
                      <option value="Belum">Belum Sidi</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Status Keaktifan</label>
                    <select
                      value={m.statusKeaktifan}
                      onChange={(e) => updateMemberField(idx, 'statusKeaktifan', e.target.value as ActiveStatus)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    >
                      <option value="Aktif">Aktif</option>
                      <option value="Tidak Aktif">Tidak Aktif</option>
                      <option value="Pindah">Pindah</option>
                      <option value="Meninggal">Meninggal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Status Mutasi</label>
                    <select
                      value={m.statusMutasi}
                      onChange={(e) => updateMemberField(idx, 'statusMutasi', e.target.value as MutationStatus)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-gold-500"
                    >
                      <option value="Tetap">Tetap</option>
                      <option value="Masuk">Masuk</option>
                      <option value="Keluar">Keluar</option>
                      <option value="Meninggal">Meninggal</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">No. HP / WhatsApp (Opsional)</label>
                    <input
                      type="text"
                      value={m.noHp}
                      onChange={(e) => updateMemberField(idx, 'noHp', e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-gold-500"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={resetScanner}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Batalkan
            </button>
            <button
              type="button"
              onClick={handleSaveScannedData}
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-gold-600 hover:bg-gold-700 text-white text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {isSaving ? 'Menyimpan ke Pusat...' : `Simpan ${scanResult.members.length} Anggota ke Pusat`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentScannerPanel;

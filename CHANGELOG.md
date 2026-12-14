# Changelog

## 2.3.9 - 2026-12-14

- Menambahkan Kelengkapan Rapor per kelas untuk memantau LM, TP, Formatif, Nilai Akhir, dan Deskripsi Capaian.
- Menampilkan progres Kokurikuler dan Ekstrakurikuler jika kegiatan sudah disiapkan untuk kelas terpilih.
- Memindahkan tombol Tampilkan Hadir dan Sembunyikan Hadir ke sebelah tombol BA pada Cetak Rapor Akademik SR.
- Lihat [catatan rilis dan panduan pembaruan v2.3.9](docs/releases/v2.3.9.md).

## 2.3.8 - 2026-12-11

- Membatasi pilihan kelas dan asrama sesuai penugasan serta merapikan tampilan Dashboard dan Rekap Nilai Akademik.
- Menerima NISN dengan panjang yang beragam dan mempertahankan nol di awal.
- Menambahkan pilihan tampilkan atau sembunyikan Hadir pada Rapor Akademik SR dan menyimpan kriteria Intrakurikuler per kelas dan semester.
- Membatasi akses dan input nilai PAPB sesuai varian agama, kelas penugasan, dan agama murid.
- Memisahkan perpindahan kelas dan asrama, serta menampilkan NIP terbaru Wali Asuh pada Rapor Keasramaan periode aktif.
- Lihat [catatan rilis dan panduan pembaruan v2.3.8](docs/releases/v2.3.8.md).

## 2.3.7 - 2026-12-05

- Membuka edit lingkup materi dan tujuan pembelajaran untuk Guru Mapel sesuai penugasan, memperbaiki akses Guru PABP, dan menyesuaikan akses Kokurikuler serta Ekstrakurikuler.
- Menyederhanakan Pindah Asrama dan menyaring asrama yang sudah dihapus atau dinonaktifkan dari pilihan cetak periode aktif.
- Mengembalikan logo Biodata dan Rapor serta menyelaraskan sumber data profil murid, nilai, absensi, dan nama Orang Tua/Wali.
- Menambahkan label NIP untuk Wali Asrama, Wali Asuh, dan Kepala Sekolah pada PDF Rapor Keasramaan.
- Lihat [catatan rilis dan panduan pembaruan v2.3.7](docs/releases/v2.3.7.md).

## 2.3.6 - 2026-11-29

- Penugasan Guru Mapel mengikuti pasangan kelas, semester, dan mapel. Wali Kelas dapat mengelola penilaian serta rekap akademik kelas binaannya.
- Intrakurikuler dapat menarik mapel dari Kurikulum sesuai jenjang dan menautkan mapel lama dengan mempertahankan ID-nya.
- Murid Pasif memuat penambahan murid, impor dan ekspor, unduhan templat, serta hapus permanen sesuai hak akses. Aksi di Murid Kelas dan Murid Asrama menggunakan ikon arsip.
- Tabel peserta didik dan pegawai memakai warna baris sesuai jenis kelamin. Tampilan Semua Murid dan Keasramaan diringkas. Level Martikulasi pada Rekap Nilai Akademik dapat dibuka seperti Rata-rata Intrakurikuler.
- Lihat [catatan rilis dan panduan pembaruan v2.3.6](docs/releases/v2.3.6.md).

## 2.3.5 - 2026-11-13

- Menyesuaikan akses Kurikulum untuk Waka Kurikulum, Admin, dan Kepala Sekolah serta akses input Martikulasi sesuai role dan penugasan.
- Menambahkan level dan delapan capaian Martikulasi pada rekap akademik serta leger Excel, dengan kelompok Akademik/Asrama dan judul kolom ringkas.
- Menggunakan periode bulan pada Rekap Absensi Kegiatan; indikator tindak lanjut menghitung seluruh bulan yang dipilih dan tetap membaca presensi historis sebelum tanggal masuk hasil impor.
- Menyesuaikan akses empat menu peserta didik, memperkuat batas kelas/asrama/anak binaan, serta menolak perubahan data, foto, dan kesehatan dari akun baca-saja.
- Merapikan ukuran dan susunan kartu dashboard, menghapus Rincian 7 hari, dan menghapus pilihan periode/asrama berulang dari halaman keasramaan.
- Panduan pembaruan dan hasil pengujian tersedia pada [catatan rilis v2.3.5](docs/releases/v2.3.5.md).

## 2.3.4 - 2026-11-09

- Merapikan tabel peserta didik, menambahkan akses informasi murid dan nama wali asuh, serta mengikuti pilihan kelas/asrama pada navbar.
- Mengikat Data Asrama ke semester aktif pada Data Rapor. Periode baru mulai kosong; riwayat penempatan dan penilaian lama tetap disimpan.
- Memperkuat pergantian periode: salin biodata dengan identitas stabil, retensi tahun ajaran, kesinambungan portal wali, profil, QR, pertumbuhan, dan izin pulang.
- Mengelompokkan pilihan Cetak Dokumen dan menambahkan Daftar Murid dan Wali Asuh per kelas, per asrama, atau per wali asuh, lengkap dengan kop sekolah ringkas.
- Panduan pembaruan dan batasan tersedia pada [catatan rilis v2.3.4](docs/releases/v2.3.4.md).

## 2.3.3 - 2026-11-05

- Menambahkan hapus asrama dengan konfirmasi; penempatan penghuni dan penugasan wali otomatis diakhiri, sementara riwayat, nilai, dan catatan tetap tersimpan.
- Memperbarui impor/ekspor murid menjadi 67 kolom: 52 kolom Setara dan 15 kolom Kaganga, termasuk kode QR. Murid baru masuk Murid Pasif, kelas murid lama tetap, dan NIS sementara tersedia jika diperlukan.
- Mempertahankan QR pribadi murid lintas kelas, asrama, semester, dan tahun ajaran melalui identitas murid. Scan mengikuti data serta penugasan semester aktif.
- Menambahkan pencadangan/pemulihan kode QR melalui CSV dan XLSX, dengan pemeriksaan identitas, konflik, pencabutan kartu, dan hak akses.
- Panduan pembaruan, pengujian, serta batasan tersedia pada [catatan rilis v2.3.3](docs/releases/v2.3.3.md). Audit pergantian tahun ajaran dicatat pada [issue #8](https://github.com/Argilang14/Kaganga-Data/issues/8) untuk pekerjaan berikutnya.

## 2.3.2 - 2026-11-04

- Menggabungkan status dan riwayat murid melalui Semua Murid, menyediakan Murid Pasif untuk penempatan kelas/asrama, serta menambahkan Wali Asuh dan aksi pada daftar murid asrama.
- Memisahkan penilaian keasramaan dari kelas akademik berdasarkan penempatan asrama, semester, dan anak binaan Wali Asuh.
- Menggabungkan Jabatan Akses ke role akun serta membatasi akses wali kelas dan guru mapel sesuai penugasan.
- Memperbaiki rekap bulanan izin, sakit, alfa, kepulangan, dan murid belum tercatat, serta pencatatan Pulang manual dari dialog scan.
- Menyesuaikan kolom capaian dan tanda tangan PDF Martikulasi serta mempertahankan model UI dan rapor asrama yang telah disepakati.
- Panduan pembaruan dan batasan tersedia pada [catatan rilis v2.3.2](docs/releases/v2.3.2.md).

## 2.2.8 - 2026-10-25

### Fitur dan perbaikan

- Mengelompokkan Scan QR menjadi Pegawai, Sekolah, Makan, Asrama, dan Pulang sesuai izin akun. Scan kelas terhubung dengan monitoring kelas dan jurnal mengajar.
- Menambahkan role Tim Keamanan serta konfirmasi keluar/kembali berdasarkan izin pulang, identitas penjemput, dan hubungan dengan murid.
- Menampilkan pemberitahuan scan ganda lintas perangkat beserta petugas pencatat, tanpa menimpa catatan sebelumnya.
- Melengkapi murid belum tercatat langsung dari dialog ringkasan scan dengan status eksplisit sesuai izin; tidak otomatis dianggap alfa.
- Memindahkan cetak QR kelas ke Cetak Dokumen, dengan pemilih kelas dan pratinjau PDF.
- Merapikan Data Pegawai, Arsip Murid & Alumni, Riwayat Pertumbuhan, Data Mata Pelajaran, jadwal, pengaturan jadwal, serta pengaturan dan asesmen martikulasi.
- Memisahkan tindak lanjut sakit, izin pulang, dan alfa pada Rekap Absensi.
- Menyamakan perhitungan RTS impor dan input manual serta menambahkan aset kop/pengesahan untuk cetak jadwal dengan cakupan induk dan jenjang.
- Menampilkan menu Status Akhir hanya ketika semester genap aktif, termasuk pada pencarian menu. Data dan izin akses tidak berubah.

### Catatan pembaruan

- Cadangkan database dan folder foto/lampiran di PC server sebelum memperbarui. Installer tidak memuat database operasional sekolah.
- AppId, port 1206, dan direktori data Kaganga-data tetap dipertahankan. Perubahan skema absensi diterapkan secara aditif.
- Scan kelas dan konfirmasi perjalanan membutuhkan koneksi server. Kamera pada perangkat client memerlukan HTTPS.
- Integrasi SIAP SR masih berupa audit/rencana; rilis ini tidak menyinkronkan data dengan layanan eksternal tersebut.

## 2.2.6 - 2026-10-11

### Perbaikan

- Memperbaiki validasi input NPSN delapan digit pada Form Sekolah dan Satuan Pendidikan, serta mempertahankan isian jenjang lain yang belum disimpan.
- Memeriksa identitas satuan dan penandatangan jadwal/kalender sebelum membuat token PDF. Pesan kegagalan server ditampilkan pada preview, bukan hanya "Gagal memuat PDF".
- Mempertahankan nama sekolah induk pada kop jadwal seluruh jenjang dan nama satuan resmi pada cetak per jenjang.
- Memperkuat pemeriksaan identitas murid, pemisahan snapshot lama dan identitas aktif, serta pengamanan hapus permanen murid berstatus keluar sekolah.
- Menambahkan desain kartu absensi QR-only portrait 94 x 123 mm, empat kartu per A4, memakai QR murid yang sudah ada. Model foto+QR dan dua sisi tetap tersedia.
- Merapikan Catat Absensi dan Rekap Absensi dengan filter, tombol, ringkasan berwarna, dan tabel responsif; aturan akses dan catatan absensi tetap dipertahankan.

### Catatan Pembaruan

- Backup database dan foto/lampiran di PC server sebelum memasang pembaruan. Paket installer menggunakan database awal bersih, bukan data sekolah.
- Identitas/NPSN SD, SMP, dan SMA tetap harus diisi dan disimpan di Satuan Pendidikan. Pembaruan tidak mengarang NPSN atau mengganti snapshot dokumen lama.
- Hapus permanen hanya untuk admin dengan pemeriksaan riwayat terkait dan konfirmasi. Gunakan hanya untuk data salah input; alumni dan riwayat sah sebaiknya tetap diarsipkan.

## 2.2.2 - 2026-10-03

### Fitur dan perbaikan

- Menambahkan Kartu Ujian Meja pada Cetak Dokumen dengan delapan kartu 94 x 62 mm dalam A4 portrait (dua kolom, empat baris).
- Menggunakan kop sekolah aktif dan peserta sesi ujian, dengan filter kelas dan ruang serta pratinjau PDF di halaman yang sama.
- Menambahkan Akun LMS ON/OFF (bawaan OFF) dan TTD Kepsek ON/OFF (bawaan ON) khusus kartu meja. TTD OFF menyembunyikan seluruh blok tempat/tanggal, jabatan, nama, dan NIP.
- Membersihkan preview ketika pilihan dokumen, sesi, kelas, ruang, LMS, atau TTD berubah agar PDF lama tidak digunakan untuk pilihan baru.
- Mempertahankan ukuran, QR absensi, dan tanda tangan pada kartu ujian biasa.

### Catatan pembaruan

- Tidak ada migrasi database baru untuk fitur kartu meja; tidak mengubah nomor peserta atau data kepala sekolah.
- Cadangkan database dan folder foto/lampiran sebelum memasang pembaruan di server sekolah.
- Nama dan lisensi Kaganga, AppId installer, port 1206, serta direktori Kaganga-data tetap dipertahankan.
- Masalah identitas murid dengan NISN placeholder/duplikat seperti 000 masih terbuka. Rilis ini tidak memperbaikinya; jangan menghapus murid atau mengimpor ulang data untuk memulihkan daftar yang tampak kosong sebelum audit dan perbaikan khusus dilakukan.

## 2.2.1 - 2026-10-03

### Fitur dan perbaikan

- Menambahkan Jabatan Akses untuk Kepala Sekolah, Waka Kesiswaan, Kurikulum, Sarana Prasarana, Keasramaan, dan Operator, termasuk filter jabatan pada Manajemen Pengguna.
- Memberikan akses operasional lintas kelas sesuai jabatan, dengan pengaturan sistem, manajemen pengguna, dan backup database tetap khusus admin.
- Menampilkan popup penggantian kata sandi saat login pertama serta membatasi penggunaan akun sampai kata sandi bawaan diganti.
- Memastikan akun admin bawaan pada instalasi baru juga wajib mengganti kata sandi, tanpa mereset sandi akun yang sudah ada.
- Memperbaiki putaran pengalihan antara penggantian sandi dan formulir sekolah pada instalasi baru yang belum memiliki data sekolah.
- Memperbarui override js-yaml dan qs untuk menutup temuan penolakan layanan yang tersedia patch kompatibelnya.
- Menyempurnakan kartu peserta ujian menjadi 94 x 123 mm, empat kartu pada A4 portrait, dengan identitas dan tanda tangan lebih mudah dibaca.
- Menambahkan tombol QR Absensi dan Akun LMS ON/OFF pada cetak kartu ujian; akun LMS tidak ditampilkan secara bawaan untuk ujian berbasis kertas.
- Menghapus baris NIS dari kartu ujian dan menggunakan nomor peserta berupa NPSN sekolah aktif diikuti urutan peserta lintas kelas.
- Menambahkan aksi Nomori Ulang yang mempertahankan urutan penambahan kelas dan data peserta lainnya tanpa mengubah nomor lama secara otomatis.

### Catatan pembaruan

- Cadangkan database dan folder foto/lampiran sebelum memasang pembaruan.
- Installer tetap memakai identitas dan lisensi Kaganga, AppId yang sama, port 1206, serta direktori data Kaganga-data.
- Kolom jabatan_akses ditambahkan secara aditif; akun lama tidak otomatis memperoleh jabatan atau akses tambahan.
- Nomor peserta yang sudah tersimpan tetap berlaku sampai admin menjalankan Nomori Ulang. Cetak ulang kartu setelah penomoran diubah.
- QR kartu ujian memakai token absensi murid yang sama, bukan QR baru yang terpisah.

## 2.2.0 - 2026-09-28

### Fitur utama

- Menambahkan fondasi arsip murid dan alumni, riwayat kelas, audit aktivitas, pusat persetujuan, manajemen berkas, notifikasi, serta operasional server dan backup.
- Menambahkan dashboard pimpinan, inventaris dan sarana prasarana, pengumuman dan agenda, komunikasi terintegrasi, Portal Wali Murid berbasis akun, manajemen ruangan, rekomendasi jadwal, dan sesi ujian.
- Menambahkan kartu peserta ujian, penyempurnaan kartu absensi atau kartu pelajar, pratinjau PDF, dan tata letak delapan kartu pada kertas A4.
- Menambahkan pemantauan absensi kegiatan, pencatatan izin pulang, tindak lanjut sakit atau alfa berulang, serta PDF rekap absensi kegiatan.

### Penyempurnaan

- Merapikan dashboard, Data Pegawai, Riwayat Pertumbuhan, Martikulasi, Presensi Pegawai, Rekap Kegiatan, menu Cetak, dan navigasi responsif.
- Menyempurnakan manajemen pengguna, ringkasan penugasan, sesi perangkat, keamanan perubahan data, dan pengaturan izin fitur baru.
- Memindahkan formulir impor Rekap Kegiatan dan Catat Izin Pulang ke dialog khusus yang lebih ringkas dan responsif.
- Mengelompokkan Portal Wali Murid, Komunikasi, serta Pengumuman dan Agenda ke menu Lain-lain tanpa mengubah izin masing-masing.
- Memperkuat penyimpanan foto dan lampiran di luar SQLite, thumbnail, pembersihan file, pemeriksaan kesehatan database, serta backup bertingkat.

### Catatan pembaruan

- Cadangkan database dan folder lampiran sebelum memasang pembaruan.
- Installer tetap memakai `AppId` Kaganga yang sama, port `1206`, dan direktori data `%LOCALAPPDATA%\Kaganga-data`.
- Data sekolah tidak dimasukkan ke installer dan database pengguna tidak ditimpa saat pembaruan.
- Kaganga membuat backup otomatis sebelum migrasi versi baru dijalankan.

## 2.1.9 - 2026-09-21

### Fitur dan perbaikan

- Menambahkan impor, pratinjau, dan ekspor Excel untuk data kokurikuler.
- Memperketat pembatasan pengelolaan intrakurikuler dan kokurikuler berdasarkan sekolah, kelas, serta penugasan pengguna.
- Menampilkan ringkasan tugas tambahan pada Manajemen Pengguna tanpa menggabungkan atau mengubah akun secara otomatis.
- Menyeragamkan identitas dan teks lisensi installer menjadi Kaganga.

### Catatan pembaruan

- Cadangkan database sebelum memasang pembaruan.
- Installer tetap menggunakan port aplikasi `1206` dan lokasi data `%LOCALAPPDATA%\Kaganga-data`.
- Installer memakai `AppId` Kaganga yang sama sehingga pemasangan memperbarui versi sebelumnya tanpa membuat aplikasi baru.
- Kompatibilitas nama teknis lama tetap dipertahankan hanya untuk migrasi data dan pembaruan instalasi lama.

## 2.1.8 - 2026-09-15

### Perbaikan rilis

- Memperbaiki pipeline installer agar selalu membangun aplikasi dan membuat staging baru sebelum kompilasi.
- Memastikan seluruh fitur dan rute terbaru masuk ke paket Windows, termasuk RPM dan lampiran pembelajaran.
- Mencegah installer memakai staging lama yang hanya memiliki nomor versi terbaru.
- Mempertahankan mekanisme backup, migrasi aman, port `1206`, dan direktori data Kaganga yang sama.

## 2.1.7 - 2026-09-15

### Fitur dan perbaikan

- Menambahkan generator RPM dan lampiran pembelajaran berbantuan AI dengan pratinjau serta ekspor PDF.
- Menyusun ulang Cetak Dokumen dan Cetak Raport berdasarkan jenis sekolah, termasuk pratinjau Buku Tamu Digital.
- Menambahkan ringkasan absensi harian dan kelengkapan data pada dashboard.
- Memperkuat pembatasan menu, ekspor, dan data kelas berdasarkan peran serta penugasan pengguna.
- Merapikan Presensi Pegawai, jenis pegawai, dan ringkasan jumlah murid yang ditangani.
- Menyeragamkan nama berkas PDF berdasarkan dokumen, murid, kelas, dan tahun ajaran.
- Meningkatkan keamanan backup dan pemulihan SQLite, termasuk validasi database Kaganga dan rollback saat impor gagal.
- Menaikkan batas impor backup menjadi 512 MB untuk mendukung database sekolah yang berkembang.

### Catatan pembaruan

- Cadangkan database sebelum memasang pembaruan.
- Installer tetap menggunakan port aplikasi `1206` dan lokasi data `%LOCALAPPDATA%\Kaganga-data`.
- Installer memakai `AppId` Kaganga yang sama sehingga pemasangan memperbarui aplikasi sebelumnya.
- Migrasi dan pemulihan database tidak menghapus data sekolah yang sudah ada.

## 2.1.3 - 2026-09-06

### Fitur dan perbaikan

- Menyempurnakan formulir SPPD dan Dinas Luar serta merapikan pengelompokan menu Surat Menyurat.
- Memindahkan Buku Tamu ke Surat Menyurat dan Presensi Pegawai ke menu Absensi.
- Menambahkan pilihan latar dokumen pada Jurnal Mengajar serta dokumen Martikulasi.
- Menyempurnakan penilaian Martikulasi, termasuk input massal dan level penempatan Dasar, Madya, atau Mahir.
- Memperbarui pengelolaan mata pelajaran intrakurikuler, impor, ekspor, dan pembatasan akses berdasarkan penugasan.
- Merapikan halaman Pengaturan dan memperkuat manajemen pengguna, keamanan kata sandi, izin khusus, serta pemulihan akses.
- Menambahkan dukungan drag-and-drop sentuh pada Jadwal Pelajaran dan pengurutan mata pelajaran.
- Mempertahankan seluruh validasi kelas, jenjang, slot pelajaran, kegiatan non-JP, merge jadwal, dan target JP mingguan.

### Catatan pembaruan

- Cadangkan database sebelum memasang pembaruan.
- Installer tetap menggunakan port aplikasi `1206` dan lokasi data `%LOCALAPPDATA%\Kaganga-data`.
- Saat pertama dijalankan, Kaganga membuat backup database sebelum migrasi versi `2.1.3`.
- Migrasi bersifat idempoten dan tidak menghapus data sekolah, pengguna, pegawai, murid, nilai, atau jadwal yang sudah ada.
- Installer tetap memakai `AppId` Kaganga yang sama agar pemasangan memperbarui aplikasi sebelumnya.

## 2.1.0 - 2026-09-04

### Fitur dan perbaikan

- Menambahkan Buku Tamu digital dengan tautan tamu, tanda tangan, dan pemisahan data per sekolah.
- Menambahkan Presensi Pegawai beserta rekap dan dokumen cetaknya.
- Menambahkan sinkronisasi Dapodik yang tervalidasi serta dokumentasi penggunaan untuk Kaganga.
- Menambahkan bantuan AI opsional untuk menyusun Tujuan Pembelajaran tanpa mengubah data otomatis.
- Menyempurnakan Surat Menyurat, termasuk SPPD dan Dinas Luar, dengan penyimpanan lampiran yang aman.
- Menambahkan asesmen dan dokumen Martikulasi: SK Tim, Raport Hasil, serta STTM dengan snapshot dokumen.
- Menyeragamkan kop Jadwal Pelajaran, Kalender Pendidikan, Jurnal Mengajar, dan dokumen Martikulasi berdasarkan Data Sekolah.
- Menyempurnakan pengaturan presensi, rekap absensi, keamanan login, izin pengguna, bantuan kontekstual, dan tampilan menu.

### Catatan pembaruan

- Cadangkan database sebelum memasang pembaruan.
- Installer tetap menggunakan port aplikasi `1206` dan lokasi data `%LOCALAPPDATA%\Kaganga-data`.
- Saat pertama dijalankan, Kaganga membuat backup sebelum migrasi versi `2.1.0`.
- Migrasi tabel baru dijalankan secara idempoten dan tidak menghapus data sekolah yang sudah ada.
- Direktori lama `%LOCALAPPDATA%\Rapkumer-data` hanya digunakan sebagai sumber migrasi jika database Kaganga belum tersedia.

## 2.0.4 - 2026-08-07

### Fitur dan perbaikan

- Merapikan tabel Data Pegawai dan menambahkan tampilan detail pegawai tanpa menggandakan data penugasan maupun akun pengguna.
- Memperbaiki penyuntingan Kegiatan Non-Mapel agar kode dan nama yang diubah tersimpan serta tersinkron ke jadwal terkait.
- Mempertahankan pilihan hari aktif setelah jam pelajaran disimpan atau dihapus pada Pengaturan Jadwal.
- Menyatukan sumber QR kartu absensi serta mendukung foto murid dan pencetakan kartu secara massal pada kertas A4.
- Menambahkan pilihan tampilan padat dan mudah dibaca pada Cetak Jadwal Pelajaran.
- Memperbaiki tampilan multi-halaman agar tabel jadwal tetap menyatu, blok merge tetap utuh, dan ruang halaman digunakan lebih efektif.
- Memperjelas kode mata pelajaran dan kegiatan, garis tabel, keterangan guru, kop dokumen, tanda tangan, serta posisi catatan cetak.

### Catatan pembaruan

- Cadangkan database sebelum memasang pembaruan.
- Installer menggunakan port aplikasi tetap `1206` dan tidak membuat port aplikasi baru.
- Installer tidak menimpa database yang sudah ada di `%LOCALAPPDATA%\Kaganga-data`.

## 2.0.3 - 2026-07-31

### Perbaikan

- Menyatukan sumber Pengaturan Jadwal, Jadwal Pelajaran, validasi penyimpanan, dan Cetak Jadwal Pelajaran.
- Memperbaiki penyimpanan serta pemuatan ulang item mata pelajaran dan kegiatan hasil drag-and-drop.
- Memisahkan slot pelajaran dan kegiatan non-mapel agar kegiatan tidak dihitung sebagai JP.
- Menambahkan penyuntingan Kegiatan Non-Mapel serta sinkronisasi kode, nama, kategori, dan warna ke jadwal yang sudah tersimpan.
- Mencegah mata pelajaran ditempatkan pada slot kegiatan, istirahat, atau slot nonaktif.
- Memperbaiki merge blok mapel dan kegiatan agar tetap utuh setelah disimpan dan dimuat ulang.
- Memperbaiki Cetak Jadwal Pelajaran agar hanya menampilkan item yang benar-benar tersimpan, memakai template aktif, serta menggunakan garis tabel hitam.
- Menambahkan migrasi kompatibilitas untuk menyatukan data kegiatan jadwal lama tanpa menghapus data pengguna.

### Catatan pembaruan

- Cadangkan database sebelum memasang pembaruan.
- Installer menggunakan port aplikasi tetap `1206` dan tidak membuat port aplikasi baru.
- Installer tidak menimpa database yang sudah ada di `%LOCALAPPDATA%\Kaganga-data`.

## 2.0.2 - 2026-07-27

### Perbaikan

- Memperbaiki migrasi database lama yang dapat menyebabkan `500 Internal Error` setelah instalasi ulang atau pembaruan.
- Mempertahankan data pengguna saat aplikasi diperbarui dan menggunakan port aplikasi tetap `1206`.
- Memastikan installer baru hanya membawa database awal yang bersih tanpa data sekolah pengembangan.
- Memperbarui dependency transitif yang memiliki patch keamanan kompatibel.
- Memperbaiki jadwal pelajaran, cetak jadwal dan kalender pendidikan, input nilai sumatif, serta halaman Tentang Aplikasi.

### Catatan pembaruan

- Cadangkan database sebelum memasang pembaruan.
- Installer tidak menimpa database yang sudah ada di `%LOCALAPPDATA%\Kaganga-data`.

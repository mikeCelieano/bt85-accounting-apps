# BT85

[English](#english) | [Bahasa Indonesia](#bahasa-indonesia)

## English

BT85 is the cash book of a small kiosk business. It runs in the browser and installs like a normal app on Android, iPhone, iPad and Windows. Staff use it at the counter to record money coming in, money going out and money moved between cash accounts (kas). The owners use it to check balances, approve corrections, follow profit on the Dasbor, print cash reports and send invoices.

The interface is in Bahasa Indonesia only. Older people, 50 to 70 and up, are among the main users and some of them had never used an app before, so each screen has one main action, body text is at least 16 px, touch targets are at least 44 px and every icon has a text label. Each person can switch the display size between Kecil, Sedang and Besar.

- Live app: https://bt85.m-celieano.workers.dev
- Current version: 1.1.5, released 2026-12-04 (the number lives in `package.json`)

### Contents

- [What the app does](#what-the-app-does)
- [Terms used in the app](#terms-used-in-the-app)
- [How it is built](#how-it-is-built)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Build](#build)
- [Deploy](#deploy)
- [Accounts and sign-in](#accounts-and-sign-in)
- [Business rules](#business-rules)
- [Looker Studio](#looker-studio)
- [Installing the app on a device](#installing-the-app-on-a-device)
- [Release history](#release-history)

### What the app does

There are two roles, staff and manager. Permissions are enforced in the database, so the limits below hold even for someone who calls the API by hand.

#### Staff

Staff work only on the kas a manager has opened for them. From the kas page they can:

- record a Pemasukan (money in), a Pengeluaran (money out) or a Transfer to another kas, dated today;
- tick "Transaksi In-Out" on an expense that was paid out of the takings before the cash was counted;
- split one Pembelian over several items with "Beberapa barang" (2 to 20 lines);
- read the ledger of today and the 7 days before, with a running balance and the "Setoran hari ini" summary;
- fix or delete their own entry on the day they made it.

Anything outside that goes to a manager as a request. That covers changing an older entry and recording an entry for an earlier date in the 7-day window.

If the internet drops, new entries for today are kept on the device and sent automatically when the connection comes back. A yellow bar shows how many are waiting ("1 catatan menunggu internet"). Edits, deletes and requests need a connection. On iPhone, waiting entries are sent when the app is opened again.

#### Managers

Managers can do everything staff can, on every kas and for any past date. On top of that:

| Menu | What it covers |
|---|---|
| Permintaan Perubahan | Approve or reject staff requests, restore deleted entries, see the change history of any entry |
| Dasbor | Period per month, per year or a chosen date range; Pendapatan, HPP, Laba Kotor, margin, Biaya Operasional, Laba Bersih and net cash flow, compared with the previous month or year; drill-down by category, rincian and item; Sales TO per salesperson with their incentive |
| Laporan Kas | Daily, monthly and yearly cash reports per kas, downloadable as PDF or Excel |
| Invoice | Customer list; invoices numbered `INV/YYYY/MM/NNNN` with optional discount, 11% PPN and shipping; the signing manager's signature; a preview before saving; Lunas, Overdue and Dibatalkan status; PDF download |
| Pengaturan | Kas; categories, rincian, sales names and Pembelian items; users and the kas each one may use; employees and Sales TO incentive rates; company profile and logo; full backup and data reset |

Invoices are separate from the cash book. When a customer pays, the money is still recorded on a kas.

### Terms used in the app

| Term | Meaning |
|---|---|
| Kas | A place where money is kept: the cash drawer, a bank account. Every kas has its own page and balance. |
| Pemasukan / Pengeluaran | Money in / money out |
| Transfer (Pindah Kas) | Money moved from one kas to another. It never counts as income or cost. |
| Kategori, Rincian | Category and subcategory of an entry. The Sales TO category uses salesperson names as its rincian. |
| Sales TO | Money handed in by a salesperson, recorded under that person's name |
| Transaksi In-Out | An expense paid straight out of the takings before the cash was counted |
| Setoran hari ini | Today's takings, expenses and closing balance for one kas |
| Pendapatan, HPP | Revenue; cost of goods sold (the Pembelian category, cash basis) |
| Laba Kotor, Laba Bersih | Gross profit, net profit |
| Permintaan Perubahan | A staff request to change, delete or back-date an entry |
| Karyawan | Employee. Used for per-person expenses such as meal money and for Sales TO incentives. |

### How it is built

- Next.js 16 with the App Router, TypeScript and Tailwind CSS 4, exported as static files (`output: "export"`). There is no server code at all: no route handlers, server actions or middleware. Pages that need an id read it from the query string, for example `/kas/?id=<uuid>&bulan=2026-12`.
- Cloudflare Workers static assets serves the `out/` folder (`wrangler.jsonc`).
- Supabase provides Postgres, Auth and one Edge Function. The browser talks to Supabase directly with the publishable key and the user's session.
- Every permission and business rule lives in Postgres. All tables have row level security, the `authenticated` role cannot insert, update or delete any table, and every write goes through a `SECURITY DEFINER` function that checks the role, kas access, date window and row version. Errors come back as short keys (`not_today`, `version_conflict`, ...) that the app turns into plain Indonesian.
- Money is stored as a `bigint` of whole rupiah and shown as `IDR 15,048,000.00`. Timestamps are stored in UTC; days and months follow Asia/Jakarta (WIB). Dates are shown as dd/mm/yyyy with a 24-hour clock.
- Balances are calculated from the entries every time and never stored.
- Entries are never removed from the database. "Hapus" cancels an entry with a reason, which takes it out of balances and reports; a manager can restore it. Triggers copy every change into an append-only audit log.
- The device creates the id of each new entry, so an entry sent twice after a dropped connection is still stored once. Entries waiting for the internet sit in IndexedDB, per user.
- A small service worker, written into `out/` after the build, precaches the app so it opens without a connection. It never caches Supabase responses. After a deploy the app shows "Versi baru tersedia" with a "Perbarui" button, and it never reloads over a form that has input in it.
- PDF files (`@react-pdf/renderer`) and Excel files (`exceljs`) are built on the user's device. Their code loads only when someone asks for a file. Charts use Recharts.
- `scripts/build-headers.ts` writes `out/_headers` with a per-page Content Security Policy, HSTS and the other security headers.

### Repository layout

```
src/
  app/                      routes: masuk, kas, permintaan, dasbor, laporan-kas, invoice, pengaturan, akun
  components/               shared UI components and the app shell
  features/
    entries/                kas page, ledger, entry forms
    offline/                outbox for entries made without internet
    pwa/                    service worker template and build step, update prompt
    requests/               change requests, staff and manager sides
    manager/                Dasbor, cash reports, exports, Pengaturan
    invoices/               customers, invoice form, list, PDF
  lib/
    api/                    typed wrappers around the database functions
    supabase/               client and database types
    format/                 IDR, dates, terbilang (amounts in words)
    auth/  validation/  display-size/  pwa-install/
supabase/
  migrations/               schema, RLS, database functions, reporting views
  functions/admin-users/    Edge Function that creates and updates user accounts
  config.jsonc              Supabase CLI settings for the local stack and the hosted project
scripts/                    post-build steps
public/                     icons, robots.txt, base _headers
```

### Run it locally

You need Node.js (releases are built with Node 26) and npm. Docker is only needed for a local Supabase stack.

```sh
npm ci
cp .env.example .env.local    # then fill in the values
npm run dev                   # http://localhost:3000
```

The dev server also accepts this computer's LAN addresses, so a phone on the same Wi-Fi can open `http://<computer-ip>:3000`.

To work against a local database instead of a hosted project:

```sh
npx supabase start            # starts Postgres, Auth and the API in Docker
npx supabase db reset         # applies supabase/migrations to an empty database
npx supabase status           # prints the API URL and keys for .env.local
```

A fresh database has the four system categories (Pendapatan, Sales TO, Pembelian, Operasional) and nothing else: no kas and no users. See [Accounts and sign-in](#accounts-and-sign-in) for the first manager.

Other scripts:

| Command | What it does |
|---|---|
| `npm run build` | Static export to `out/`, then the post-build steps |
| `npm run preview` | Serves `out/` on http://localhost:4000 |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check without output |
| `npm run db:types` | Rewrites `src/lib/supabase/database.types.ts` from the local database |

### Environment variables

Copy `.env.example` to `.env.local`. The file stays on your machine and git ignores it.

| Variable | Used by | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | app | Project URL. The build also writes it into the CSP. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | app | Publishable (anon) key |
| `SUPABASE_PROJECT_REF` | CLI | Project ref of the hosted project |
| `SUPABASE_SECRET_KEY` | admin tasks | Secret (service role) key. Never give it a `NEXT_PUBLIC_` prefix. |
| `SUPABASE_DB_PASSWORD` | CLI | Database password for `db push` and `db dump` |

The Edge Function has one secret of its own, `APP_ORIGINS`, set with `supabase secrets set` (see [Deploy](#deploy)).

### Build

`npm run build` runs `next build` and then three post-build steps:

1. `scripts/mirror-segment-files.mjs` copies Next's nested segment-prefetch files to the dotted names the client router asks for, so they resolve on static hosting.
2. `src/features/pwa/build-sw.mjs` writes `out/sw.js` with the list of files to precache. The cache name is a hash of their content, so each changed build gets a fresh cache.
3. `scripts/build-headers.ts` writes `out/_headers`.

Build with the `.env.local` of the project you are about to deploy to. The Supabase URL is baked into the bundle and into the CSP `connect-src`, so a build made for one project cannot talk to another.

### Deploy

Run these from the repository root, with the target project's `.env.local` in place, in this order.

1. Back up the database and keep the files outside the repository:

   ```sh
   npx supabase link --project-ref <project-ref>
   npx supabase db dump --remote -f backup-schema.sql
   npx supabase db dump --remote --data-only -f backup-data.sql
   ```

2. Build:

   ```sh
   npm ci
   npm run build
   ```

3. Apply new migrations. Read the dry-run list first.

   ```sh
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   ```

   The CLI takes the database password from `SUPABASE_DB_PASSWORD`. In a shell without prompts, add `--yes`.

4. If the auth settings in `supabase/config.jsonc` changed, check and push them. The `remotes` block holds the hosted site URL.

   ```sh
   npx supabase config diff
   npx supabase config push
   ```

5. If the Edge Function changed:

   ```sh
   npx supabase secrets set APP_ORIGINS=https://<app-domain>
   npx supabase functions deploy admin-users
   ```

   `APP_ORIGINS` is a comma-separated list of the exact origins allowed to call the function. Add `--use-api` to deploy without Docker. Leave JWT verification on (no `--no-verify-jwt`).

6. Deploy the site. Only `out/` is uploaded.

   ```sh
   npx wrangler deploy
   ```

7. Open the live app and sign in as a manager. Check a kas page, the Dasbor and one PDF download. People who already have the app open get the "Versi baru tersedia" prompt.

If the new version misbehaves, roll the site back with `npx wrangler rollback` (or from the Worker's Deployments tab in the Cloudflare dashboard). Migrations do not roll back on their own; if one damaged data, restore from the dumps in step 1. Then fix the problem in the code and release again.

The free Supabase plan has no automatic backups and pauses a project after about a week without use. Managers should download a full backup every week from Pengaturan > Cadangan data > Unduh cadangan data lengkap. It is one Excel file with every kas, entry (cancelled ones included), user, employee, customer, invoice, request and the change history.

### Accounts and sign-in

Nobody can sign up; public sign-up is off in Supabase Auth. People sign in with a username and password. The app turns the username into a hidden address, `<username>@login.bt85.invalid`, and signs in through Supabase Auth with it, so nobody needs a real email address.

The first manager is created once, with the secret key:

1. Create a confirmed Auth user with the email `<username>@login.bt85.invalid` and a password. In the Supabase dashboard this is Authentication > Add user with auto-confirm on, or `auth.admin.createUser({ email, password, email_confirm: true })` in code.
2. Call the database function `admin_create_profile` with the secret key. Pass `p_actor` as null, the new user's id as `p_user_id`, `p_username`, `p_name`, `p_role` set to `'manager'` and `p_signs_invoices`. Phone, email, note and kas list may be null.

From then on, managers add everyone else in Pengaturan > Pengguna. Those changes go through the `admin-users` Edge Function, which checks that the caller is an active manager before it writes anything.

- A password has 8 to 72 characters, with at least one letter and one digit.
- Until someone changes the password a manager gave them, the app shows a reminder to do so.
- A deactivated user is refused by every policy and function straight away, even with a session still open.
- A manager cannot deactivate or demote themselves, and the last active manager cannot be deactivated or demoted at all.
- A forgotten password is reset by a manager in Pengaturan > Pengguna. Keep at least two managers so one can reset the other.

### Business rules

- The balance of a kas is its opening balance, plus money in, minus money out, plus transfers in, minus transfers out, over all entries that are not cancelled.
- Staff create entries dated today only. For an earlier date inside the 7-day window they send a request, and the entry is created when a manager approves it. Managers may use any past date. Nobody can use a future date.
- Staff may edit or cancel their own entry until the end of the day they created it (WIB). After that, changes go through a request. A request becomes stale if its entry changes before a manager decides.
- Transaksi In-Out: for each kas and day the database keeps one automatic Pendapatan entry, "In-Out", equal to the total of that day's In-Out expenses. It sits just above those expenses in the ledger. The pair leaves the balance unchanged and shows revenue at its full amount.
- The Dasbor and Looker Studio read the same SQL definitions. Pendapatan is all revenue-group income, In-Out and Sales TO included. HPP is Pembelian, counted when paid (there is no stock). Laba Kotor = Pendapatan - HPP. Laba Bersih = Laba Kotor - Biaya Operasional + other income - other expenses.
- A Sales TO entry earns `amount × rate / 100`, using the employee's rate on the entry's date. A new rate applies from the day it is set, and the first rate ever set also covers older entries. The period total is rounded half up to whole rupiah once, never per entry.
- Invoice totals are calculated on the server: line totals, then the discount, then 11% PPN on the discounted amount, then shipping, which is not taxed. Each step rounds half up to whole rupiah. Invoice numbers come from a locked counter per month, so two managers saving at the same moment never get the same number. Marking an invoice as paid does not create a cash book entry.

### Looker Studio

Looker Studio is optional. The migrations create a role `looker_reader` that cannot log in until it gets a password:

```sql
alter role looker_reader with login password '<strong password>';
```

The role can read only the `reporting` schema, and its queries stop after 30 seconds. Views:

| View | Rows |
|---|---|
| `reporting.inflows`, `reporting.outflows` | One per entry, with kas, category and user names |
| `reporting.purchase_lines` | One per Pembelian line; a single-item entry is one line. Use this for item analysis. |
| `reporting.sales_incentives` | One per Sales TO entry, with the rate of that day and the unrounded incentive |
| `reporting.transfers` | One per transfer |
| `reporting.ledger` | Signed movements per kas |
| `reporting.daily_summary`, `reporting.monthly_pnl` | Totals per day; profit and loss per month |
| `reporting.account_balances` | Current balance per kas |

Connect through the Supabase session pooler: port 5432, user `looker_reader.<project-ref>`, SSL on.

### Installing the app on a device

| Device | Steps |
|---|---|
| Android (Chrome) | Menu ⋮ > Instal aplikasi (or Tambahkan ke layar utama) > Instal |
| iPhone or iPad (Safari) | Bagikan > Tambahkan ke Layar Utama > Tambah |
| Windows (Edge) | Menu ··· > Aplikasi > Pasang situs ini sebagai aplikasi > Pasang |
| Windows (Chrome) | Menu ⋮ > Instal BT85 > Instal |

The same steps are in the app under Akun saya > Pasang aplikasi. Step-by-step guides for staff and managers, in Bahasa Indonesia, are kept as Word and PDF files outside this repository.

### Release history

| Version | Released | Changes |
|---|---|---|
| 1.1.5 | 2026-12-04 | Tapping outside the side menu closes it |
| 1.1.4 | 2026-12-04 | Previous and next buttons for the Dasbor month and year |
| 1.1.3 | 2026-12-04 | Dasbor period: Per bulan, Per tahun or Pilih tanggal, compared with the previous month or year |
| 1.1.2 | 2026-12-03 | Invoice preview before saving |
| 1.1.1 | 2026-12-03 | Dasbor figures fit on phone screens |
| 1.1.0 | 2026-12-03 | Beberapa barang, Sales TO incentive rates, clickable Dasbor breakdowns |
| 1.0.8 | 2026-12-02 | Changes in Pengaturan show up without a reload |
| 1.0.7 | 2026-12-02 | Nama barang under Pembelian, report fixes on phones |
| 1.0.6 | 2026-12-03 | Calmer layout and the Kecil, Sedang, Besar display sizes |
| 1.0.5 | 2026-12-02 | Employees and per-employee expenses |
| 1.0.4 | 2026-12-01 | Reset data; hotfix 1.0.4-1 on 2026-12-02 for the users page and the staff kas summary |
| 1.0.3 | 2026-12-01 | Personal signatures, deleting inactive accounts, clearer messages |
| 1.0.2 | 2026-12-01 | Easier dropdowns on phones, names capitalised while typing, choice of which managers sign invoices |
| 1.0.1 | 2026-12-01 | "Perlu ditagih" list of overdue invoices |
| 1.0.0 | 2026-12-01 | First live release |

## Bahasa Indonesia

BT85 adalah buku kas untuk usaha kios kecil. Aplikasinya jalan di browser dan bisa dipasang seperti aplikasi biasa di Android, iPhone, iPad, dan Windows. Staf memakainya di meja kasir untuk mencatat uang masuk, uang keluar, dan uang yang dipindah antar kas. Pemilik memakainya untuk mengecek saldo, menyetujui koreksi, memantau laba di Dasbor, mencetak laporan kas, dan membuat invoice.

Tampilannya hanya dalam Bahasa Indonesia. Orang berusia 50 sampai 70 tahun ke atas termasuk pemakai utamanya, dan sebagian baru pertama kali memakai aplikasi. Karena itu setiap layar hanya punya satu aksi utama, teks minimal 16 px, area sentuh minimal 44 px, dan setiap ikon selalu ada tulisannya. Ukuran tampilan bisa diatur sendiri: Kecil, Sedang, atau Besar.

- Aplikasi live: https://bt85.m-celieano.workers.dev
- Versi saat ini: 1.1.5, rilis 04/12/2026 (nomornya ada di `package.json`)

### Isi

- [Fitur aplikasi](#fitur-aplikasi)
- [Istilah di aplikasi](#istilah-di-aplikasi)
- [Cara kerja teknis](#cara-kerja-teknis)
- [Struktur repository](#struktur-repository)
- [Menjalankan di komputer sendiri](#menjalankan-di-komputer-sendiri)
- [Variabel environment](#variabel-environment)
- [Proses build](#proses-build)
- [Cara deploy](#cara-deploy)
- [Akun dan cara masuk](#akun-dan-cara-masuk)
- [Aturan bisnis](#aturan-bisnis)
- [Laporan di Looker Studio](#laporan-di-looker-studio)
- [Memasang aplikasi di perangkat](#memasang-aplikasi-di-perangkat)
- [Riwayat rilis](#riwayat-rilis)

### Fitur aplikasi

Ada dua peran, staf dan manager. Hak akses dijaga di database, jadi batasan di bawah tetap berlaku walaupun seseorang memanggil API secara langsung.

#### Staf

Staf hanya bisa memakai kas yang sudah dibukakan manager untuknya. Dari halaman kas, staf bisa:

- mencatat Pemasukan, Pengeluaran, atau Transfer ke kas lain, untuk tanggal hari ini;
- mencentang "Transaksi In-Out" untuk pengeluaran yang diambil dari hasil jualan sebelum uangnya dihitung;
- memecah satu Pembelian menjadi beberapa barang lewat "Beberapa barang" (2 sampai 20 baris);
- melihat catatan hari ini dan 7 hari sebelumnya, lengkap dengan saldo berjalan dan ringkasan "Setoran hari ini";
- memperbaiki atau menghapus catatannya sendiri pada hari catatan itu dibuat.

Di luar itu, staf mengirim permintaan ke manager, misalnya untuk mengubah catatan lama atau mencatat untuk tanggal yang sudah lewat dalam 7 hari terakhir.

Kalau internet putus, catatan baru untuk hari ini disimpan dulu di HP dan dikirim otomatis begitu internet kembali. Bar kuning menunjukkan berapa catatan yang menunggu ("1 catatan menunggu internet"). Mengubah, menghapus, dan mengirim permintaan butuh internet. Di iPhone, catatan yang menunggu baru terkirim saat aplikasi dibuka lagi.

#### Manager

Manager bisa melakukan semua yang bisa dilakukan staf, di semua kas dan untuk tanggal mana pun yang sudah lewat. Selain itu:

| Menu | Isinya |
|---|---|
| Permintaan Perubahan | Menyetujui atau menolak permintaan staf, memulihkan catatan yang dihapus, melihat riwayat perubahan setiap catatan |
| Dasbor | Periode per bulan, per tahun, atau rentang tanggal pilihan sendiri; Pendapatan, HPP, Laba Kotor, margin, Biaya Operasional, Laba Bersih, dan arus kas bersih, dibandingkan dengan bulan atau tahun sebelumnya; bisa ditelusuri per kategori, rincian, dan barang; Sales TO per sales beserta insentifnya |
| Laporan Kas | Laporan kas harian, bulanan, dan tahunan per kas, bisa diunduh sebagai PDF atau Excel |
| Invoice | Daftar customer; invoice bernomor `INV/YYYY/MM/NNNN` dengan diskon, PPN 11%, dan ongkos kirim yang semuanya opsional; tanda tangan manager penanda tangan; preview sebelum disimpan; status Lunas, Overdue, dan Dibatalkan; unduh PDF |
| Pengaturan | Kas; kategori, rincian, nama sales, dan barang untuk Pembelian; pengguna dan kas yang boleh dipakai masing-masing; karyawan dan tarif insentif Sales TO; profil dan logo perusahaan; cadangan data lengkap dan reset data |

Invoice terpisah dari buku kas. Kalau customer membayar, uangnya tetap dicatat di salah satu kas.

### Istilah di aplikasi

| Istilah | Artinya |
|---|---|
| Kas | Tempat uang disimpan, misalnya laci uang tunai atau rekening bank. Setiap kas punya halaman dan saldo sendiri. |
| Pemasukan / Pengeluaran | Uang masuk / uang keluar |
| Transfer (Pindah Kas) | Uang yang dipindah dari satu kas ke kas lain. Tidak pernah dihitung sebagai pendapatan atau biaya. |
| Kategori, Rincian | Kategori dan subkategori sebuah catatan. Rincian di kategori Sales TO berisi nama-nama sales. |
| Sales TO | Uang setoran dari sales, dicatat atas nama sales itu |
| Transaksi In-Out | Pengeluaran yang langsung diambil dari hasil jualan sebelum uangnya dihitung |
| Setoran hari ini | Pendapatan, pengeluaran, dan saldo akhir hari ini untuk satu kas |
| Pendapatan, HPP | Omzet; harga pokok penjualan (kategori Pembelian, dihitung saat dibayar) |
| Laba Kotor, Laba Bersih | Pendapatan dikurangi HPP; laba setelah semua biaya |
| Permintaan Perubahan | Permintaan staf untuk mengubah, menghapus, atau mencatat mundur sebuah catatan |
| Karyawan | Dipakai untuk pengeluaran per orang, misalnya uang makan, dan untuk insentif Sales TO |

### Cara kerja teknis

- Next.js 16 dengan App Router, TypeScript, dan Tailwind CSS 4, di-export menjadi file statis (`output: "export"`). Sama sekali tidak ada kode server: tidak ada route handler, server action, atau middleware. Halaman yang butuh id membacanya dari query string, misalnya `/kas/?id=<uuid>&bulan=2026-12`.
- Folder `out/` di-host di Cloudflare Workers static assets (`wrangler.jsonc`).
- Supabase menyediakan Postgres, Auth, dan satu Edge Function. Browser langsung terhubung ke Supabase memakai publishable key dan sesi login pengguna.
- Semua hak akses dan aturan bisnis ada di Postgres. Semua tabel memakai row level security, role `authenticated` tidak bisa insert, update, atau delete ke tabel mana pun, dan setiap penulisan lewat fungsi `SECURITY DEFINER` yang mengecek peran, akses kas, rentang tanggal, dan versi baris. Error dikirim sebagai kode pendek (`not_today`, `version_conflict`, ...) yang diterjemahkan aplikasi ke bahasa Indonesia sehari-hari.
- Uang disimpan sebagai `bigint` dalam rupiah utuh dan ditampilkan sebagai `IDR 15,048,000.00`. Waktu disimpan dalam UTC; pergantian hari dan bulan mengikuti Asia/Jakarta (WIB). Tanggal ditampilkan dd/mm/yyyy dengan format jam 24.
- Saldo selalu dihitung dari catatan dan tidak pernah disimpan.
- Catatan tidak pernah dihapus dari database. "Hapus" membatalkan catatan dengan alasan, sehingga catatan itu keluar dari saldo dan laporan, dan manager bisa memulihkannya. Trigger menyalin setiap perubahan ke audit log yang isinya hanya bisa ditambah.
- Id setiap catatan baru dibuat di perangkat, jadi catatan yang terkirim dua kali karena koneksi putus tetap tersimpan satu kali. Catatan yang menunggu internet disimpan di IndexedDB, terpisah per pengguna.
- Service worker kecil yang ditulis ke `out/` setelah build menyimpan aplikasi di cache, supaya tetap bisa dibuka tanpa internet. Respons dari Supabase tidak pernah di-cache. Setelah deploy, aplikasi menampilkan "Versi baru tersedia" dengan tombol "Perbarui", dan tidak pernah me-reload halaman saat ada formulir yang sedang diisi.
- File PDF (`@react-pdf/renderer`) dan Excel (`exceljs`) dibuat di perangkat pengguna. Kodenya baru dimuat saat ada yang meminta file. Grafik memakai Recharts.
- `scripts/build-headers.ts` menulis `out/_headers` berisi Content Security Policy per halaman, HSTS, dan header keamanan lainnya.

### Struktur repository

```
src/
  app/                      rute: masuk, kas, permintaan, dasbor, laporan-kas, invoice, pengaturan, akun
  components/               komponen UI bersama dan kerangka aplikasi
  features/
    entries/                halaman kas, daftar catatan, formulir catatan
    offline/                antrean catatan yang dibuat tanpa internet
    pwa/                    template dan langkah build service worker, pemberitahuan versi baru
    requests/               permintaan perubahan, sisi staf dan manager
    manager/                Dasbor, laporan kas, export, Pengaturan
    invoices/               customer, formulir invoice, daftar, PDF
  lib/
    api/                    pembungkus bertipe untuk fungsi-fungsi database
    supabase/               client dan tipe database
    format/                 IDR, tanggal, terbilang
    auth/  validation/  display-size/  pwa-install/
supabase/
  migrations/               skema, RLS, fungsi database, view laporan
  functions/admin-users/    Edge Function untuk membuat dan mengubah akun pengguna
  config.jsonc              pengaturan Supabase CLI untuk stack lokal dan project yang di-host
scripts/                    langkah setelah build
public/                     ikon, robots.txt, _headers dasar
```

### Menjalankan di komputer sendiri

Butuh Node.js (rilis di-build dengan Node 26) dan npm. Docker hanya perlu kalau mau menjalankan Supabase di lokal.

```sh
npm ci
cp .env.example .env.local    # lalu isi nilainya
npm run dev                   # http://localhost:3000
```

Server dev juga menerima alamat LAN komputer ini, jadi HP yang tersambung ke Wi-Fi yang sama bisa membuka `http://<ip-komputer>:3000`.

Kalau mau memakai database lokal:

```sh
npx supabase start            # menjalankan Postgres, Auth, dan API di Docker
npx supabase db reset         # menerapkan supabase/migrations ke database kosong
npx supabase status           # menampilkan URL API dan key untuk .env.local
```

Database baru hanya berisi empat kategori bawaan (Pendapatan, Sales TO, Pembelian, Operasional). Belum ada kas dan belum ada pengguna. Cara membuat manager pertama ada di [Akun dan cara masuk](#akun-dan-cara-masuk).

Script lain:

| Perintah | Fungsinya |
|---|---|
| `npm run build` | Export statis ke `out/`, lalu langkah setelah build |
| `npm run preview` | Menyajikan `out/` di http://localhost:4000 |
| `npm run lint` | ESLint |
| `npm run typecheck` | Cek TypeScript tanpa menghasilkan file |
| `npm run db:types` | Menulis ulang `src/lib/supabase/database.types.ts` dari database lokal |

### Variabel environment

Salin `.env.example` menjadi `.env.local`. File ini hanya ada di komputer Anda dan diabaikan oleh git.

| Variabel | Dipakai oleh | Catatan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | aplikasi | URL project. Saat build, URL ini juga ditulis ke CSP. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | aplikasi | Publishable key (anon) |
| `SUPABASE_PROJECT_REF` | CLI | Project ref dari project yang di-host |
| `SUPABASE_SECRET_KEY` | tugas admin | Secret key (service role). Jangan pernah diberi awalan `NEXT_PUBLIC_`. |
| `SUPABASE_DB_PASSWORD` | CLI | Password database untuk `db push` dan `db dump` |

Edge Function punya satu secret sendiri, `APP_ORIGINS`, yang diatur dengan `supabase secrets set` (lihat [Cara deploy](#cara-deploy)).

### Proses build

`npm run build` menjalankan `next build`, lalu tiga langkah tambahan:

1. `scripts/mirror-segment-files.mjs` menyalin file segment-prefetch Next yang ada di dalam subfolder ke nama bertitik yang diminta router, supaya bisa ditemukan di hosting statis.
2. `src/features/pwa/build-sw.mjs` menulis `out/sw.js` beserta daftar file yang di-cache. Nama cache-nya adalah hash dari isi file, jadi setiap build yang berubah mendapat cache baru.
3. `scripts/build-headers.ts` menulis `out/_headers`.

Build memakai `.env.local` dari project yang akan dituju. URL Supabase ikut tertanam di bundle dan di `connect-src` pada CSP, jadi hasil build untuk satu project tidak bisa dipakai untuk project lain.

### Cara deploy

Jalankan dari root repository, dengan `.env.local` milik project tujuan, sesuai urutan berikut.

1. Backup database dan simpan filenya di luar repository:

   ```sh
   npx supabase link --project-ref <project-ref>
   npx supabase db dump --remote -f backup-schema.sql
   npx supabase db dump --remote --data-only -f backup-data.sql
   ```

2. Build:

   ```sh
   npm ci
   npm run build
   ```

3. Terapkan migration baru. Baca dulu daftar dari dry-run.

   ```sh
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   ```

   CLI mengambil password database dari `SUPABASE_DB_PASSWORD`. Di shell yang tidak bisa menampilkan pertanyaan konfirmasi, tambahkan `--yes`.

4. Kalau pengaturan auth di `supabase/config.jsonc` berubah, cek lalu push. Blok `remotes` berisi URL situs yang di-host.

   ```sh
   npx supabase config diff
   npx supabase config push
   ```

5. Kalau Edge Function berubah:

   ```sh
   npx supabase secrets set APP_ORIGINS=https://<domain-aplikasi>
   npx supabase functions deploy admin-users
   ```

   `APP_ORIGINS` berisi origin yang boleh memanggil fungsi ini, ditulis persis dan dipisah koma. Tambahkan `--use-api` untuk deploy tanpa Docker. Biarkan verifikasi JWT tetap aktif (jangan pakai `--no-verify-jwt`).

6. Deploy situsnya. Hanya `out/` yang di-upload.

   ```sh
   npx wrangler deploy
   ```

7. Buka aplikasi live dan masuk sebagai manager. Cek satu halaman kas, Dasbor, dan satu unduhan PDF. Pengguna yang sedang membuka aplikasi akan melihat pemberitahuan "Versi baru tersedia".

Kalau versi baru bermasalah, kembalikan situs ke versi sebelumnya dengan `npx wrangler rollback` (atau dari tab Deployments milik Worker di dashboard Cloudflare). Migration tidak mundur dengan sendirinya. Kalau ada migration yang merusak data, pulihkan dari hasil dump di langkah 1. Setelah itu perbaiki kodenya dan rilis ulang.

Supabase paket gratis tidak punya backup otomatis dan menjeda project yang sekitar seminggu tidak dipakai. Manager sebaiknya mengunduh cadangan lengkap setiap minggu dari Pengaturan > Cadangan data > Unduh cadangan data lengkap. Hasilnya satu file Excel berisi semua kas, catatan (termasuk yang dibatalkan), pengguna, karyawan, customer, invoice, permintaan, dan riwayat perubahan.

### Akun dan cara masuk

Tidak ada pendaftaran mandiri, karena public sign-up di Supabase Auth dimatikan. Pengguna masuk dengan username dan password. Aplikasi mengubah username menjadi alamat tersembunyi, `<username>@login.bt85.invalid`, lalu masuk lewat Supabase Auth dengan alamat itu, jadi tidak ada yang butuh email asli.

Manager pertama dibuat satu kali dengan secret key:

1. Buat pengguna Auth yang sudah terkonfirmasi dengan email `<username>@login.bt85.invalid` dan sebuah password. Di dashboard Supabase caranya Authentication > Add user dengan auto-confirm aktif, atau lewat kode `auth.admin.createUser({ email, password, email_confirm: true })`.
2. Panggil fungsi database `admin_create_profile` dengan secret key. Isi `p_actor` dengan null, id pengguna baru di `p_user_id`, lalu `p_username`, `p_name`, `p_role` berisi `'manager'`, dan `p_signs_invoices`. Nomor HP, email, catatan, dan daftar kas boleh null.

Setelah itu, manager menambahkan pengguna lain di Pengaturan > Pengguna. Perubahan ini lewat Edge Function `admin-users`, yang mengecek dulu bahwa pemanggilnya manager yang masih aktif sebelum menulis apa pun.

- Password 8 sampai 72 karakter, minimal satu huruf dan satu angka.
- Selama pengguna belum mengganti password yang diberikan manager, aplikasi menampilkan pengingat untuk menggantinya.
- Pengguna yang dinonaktifkan langsung ditolak oleh semua policy dan fungsi, walaupun sesinya masih terbuka.
- Manager tidak bisa menonaktifkan atau menurunkan perannya sendiri, dan manager aktif terakhir tidak bisa dinonaktifkan atau diturunkan sama sekali.
- Password yang lupa diatur ulang oleh manager di Pengaturan > Pengguna. Sebaiknya selalu ada minimal dua manager supaya bisa saling mengatur ulang.

### Aturan bisnis

- Saldo sebuah kas = saldo awal + uang masuk - uang keluar + transfer masuk - transfer keluar, dari semua catatan yang tidak dibatalkan.
- Staf hanya bisa membuat catatan bertanggal hari ini. Untuk tanggal yang sudah lewat dalam 7 hari terakhir, staf mengirim permintaan, dan catatannya dibuat setelah manager menyetujui. Manager boleh memakai tanggal mana pun yang sudah lewat. Tanggal di masa depan tidak bisa dipakai siapa pun.
- Staf boleh mengubah atau membatalkan catatannya sendiri sampai akhir hari catatan itu dibuat (WIB). Setelah itu, perubahan harus lewat permintaan. Permintaan menjadi kedaluwarsa kalau catatannya berubah sebelum manager memutuskan.
- Transaksi In-Out: untuk setiap kas dan hari, database menyimpan satu catatan Pendapatan otomatis bernama "In-Out" yang nilainya sama dengan total pengeluaran In-Out hari itu. Catatan ini muncul tepat di atas pengeluaran-pengeluaran tersebut. Pasangan ini tidak mengubah saldo, dan pendapatan tetap tercatat utuh.
- Dasbor dan Looker Studio membaca definisi SQL yang sama. Pendapatan adalah semua pemasukan kelompok pendapatan, termasuk In-Out dan Sales TO. HPP adalah Pembelian, dihitung saat dibayar (tidak ada stok). Laba Kotor = Pendapatan - HPP. Laba Bersih = Laba Kotor - Biaya Operasional + pendapatan lain - biaya lain.
- Satu catatan Sales TO menghasilkan insentif `nominal × tarif / 100`, memakai tarif karyawan pada tanggal catatan itu. Tarif baru berlaku mulai hari ditetapkan, dan tarif pertama yang pernah diisi juga berlaku untuk catatan lama. Total satu periode dibulatkan setengah ke atas ke rupiah utuh satu kali saja, tidak per catatan.
- Total invoice dihitung di server: total per baris, lalu diskon, lalu PPN 11% dari jumlah setelah diskon, lalu ongkos kirim yang tidak kena pajak. Setiap langkah dibulatkan setengah ke atas ke rupiah utuh. Nomor invoice diambil dari penghitung per bulan yang dikunci, jadi dua manager yang menyimpan bersamaan tidak akan mendapat nomor yang sama. Menandai invoice lunas tidak membuat catatan di buku kas.

### Laporan di Looker Studio

Looker Studio tidak wajib. Migration membuat role `looker_reader` yang baru bisa login setelah diberi password:

```sql
alter role looker_reader with login password '<password yang kuat>';
```

Role ini hanya bisa membaca schema `reporting`, dan query-nya berhenti setelah 30 detik. View yang tersedia:

| View | Isi |
|---|---|
| `reporting.inflows`, `reporting.outflows` | Satu baris per catatan, dengan nama kas, kategori, dan pengguna |
| `reporting.purchase_lines` | Satu baris per baris Pembelian; catatan dengan satu barang dihitung satu baris. Pakai ini untuk analisis per barang. |
| `reporting.sales_incentives` | Satu baris per catatan Sales TO, dengan tarif hari itu dan insentif yang belum dibulatkan |
| `reporting.transfers` | Satu baris per transfer |
| `reporting.ledger` | Pergerakan uang per kas, dengan tanda plus atau minus |
| `reporting.daily_summary`, `reporting.monthly_pnl` | Total per hari; laba rugi per bulan |
| `reporting.account_balances` | Saldo saat ini per kas |

Sambungkan lewat session pooler Supabase: port 5432, user `looker_reader.<project-ref>`, SSL aktif.

### Memasang aplikasi di perangkat

| Perangkat | Langkah |
|---|---|
| Android (Chrome) | Menu ⋮ > Instal aplikasi (atau Tambahkan ke layar utama) > Instal |
| iPhone atau iPad (Safari) | Bagikan > Tambahkan ke Layar Utama > Tambah |
| Windows (Edge) | Menu ··· > Aplikasi > Pasang situs ini sebagai aplikasi > Pasang |
| Windows (Chrome) | Menu ⋮ > Instal BT85 > Instal |

Langkah yang sama ada di aplikasi, di Akun saya > Pasang aplikasi. Panduan langkah demi langkah untuk staf dan manager disimpan sebagai file Word dan PDF di luar repository ini.

### Riwayat rilis

| Versi | Rilis | Perubahan |
|---|---|---|
| 1.1.5 | 04/12/2026 | Menu samping tertutup kalau mengetuk di luarnya |
| 1.1.4 | 04/12/2026 | Tombol sebelumnya dan berikutnya untuk bulan dan tahun di Dasbor |
| 1.1.3 | 04/12/2026 | Periode Dasbor: Per bulan, Per tahun, atau Pilih tanggal, dibandingkan dengan bulan atau tahun sebelumnya |
| 1.1.2 | 03/12/2026 | Preview invoice sebelum disimpan |
| 1.1.1 | 03/12/2026 | Angka di Dasbor muat di layar HP |
| 1.1.0 | 03/12/2026 | Beberapa barang, tarif insentif Sales TO, rincian Dasbor yang bisa diklik |
| 1.0.8 | 02/12/2026 | Perubahan di Pengaturan langsung terlihat tanpa reload |
| 1.0.7 | 02/12/2026 | Nama barang di Pembelian, perbaikan laporan di HP |
| 1.0.6 | 03/12/2026 | Tampilan lebih tenang dan pilihan ukuran tampilan Kecil, Sedang, Besar |
| 1.0.5 | 02/12/2026 | Karyawan dan pengeluaran per karyawan |
| 1.0.4 | 01/12/2026 | Reset data; hotfix 1.0.4-1 pada 02/12/2026 untuk halaman pengguna dan ringkasan kas staf |
| 1.0.3 | 01/12/2026 | Tanda tangan pribadi, hapus akun nonaktif, pesan yang lebih jelas |
| 1.0.2 | 01/12/2026 | Dropdown lebih mudah dipakai di HP, nama otomatis berhuruf besar saat diketik, pilihan manager yang ikut tanda tangan invoice |
| 1.0.1 | 01/12/2026 | Daftar "Perlu ditagih" untuk invoice yang overdue |
| 1.0.0 | 01/12/2026 | Rilis live pertama |

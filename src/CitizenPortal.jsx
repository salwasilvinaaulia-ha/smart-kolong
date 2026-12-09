import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleMarker, MapContainer, Popup, TileLayer, ZoomControl } from "react-leaflet";
import { API_BASE_URL, apiRequest } from "./api.js";
import { riskColorFor, riskColors, riskLabelFor } from "./mapMarkers.js";
import "./Citizen.css";

const menu = [
  ["Beranda", "⌂"],
  ["Peta Sebaran Kolong", "⌖"],
  ["Informasi Kolong", "◈"],
  ["Informasi Keselamatan", "△"],
  ["Buat Laporan", "＋"],
  ["Riwayat Laporan Saya", "▤"],
  ["Profil Saya", "○"],
];
const incidentTypes = [
  "Kerusakan pagar pengaman",
  "Tidak tersedia papan peringatan",
  "Perubahan kondisi air",
  "Longsoran tanah",
  "Jalan akses rusak",
  "Kondisi lingkungan mencurigakan",
  "Kejadian keselamatan lainnya",
];
const emptyReport = {
  kolong_id: "",
  jenis_kejadian: incidentTypes[0],
  judul: "",
  tanggal_kejadian: new Date().toISOString().slice(0, 10),
  lokasi_kejadian: "",
  latitude: "",
  longitude: "",
  deskripsi: "",
};
const emptyPortalData = { summary: {}, risk: {}, high_risk: [], information: [], kolong: [], safety: null, potentials: [], reports: [], notifications: [] };

async function loadPortalData() {
  const [dashboard, kolong, safety, potentials, reports, notifications] = await Promise.all([
    apiRequest("public_dashboard"),
    apiRequest("public_kolong"),
    apiRequest("public_safety"),
    apiRequest("public_potentials"),
    apiRequest("my_reports"),
    apiRequest("notifications"),
  ]);
  return {
    summary: dashboard.summary || {},
    risk: dashboard.risk || {},
    high_risk: dashboard.high_risk || [],
    information: dashboard.information || [],
    kolong: kolong.data || [],
    safety,
    potentials: potentials.data || [],
    reports: reports.data || [],
    notifications: notifications.data || [],
    unread: notifications.unread || 0,
  };
}

function number(value) {
  return Number(value || 0).toLocaleString("id-ID");
}

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
}

function photoUrl(path) {
  return path ? new URL(path, API_BASE_URL).href : "";
}

function validPoint(row) {
  const latitude = Number(row.latitude);
  const longitude = Number(row.longitude);
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

function CitizenMap({ rows, height = "420px", selected, onSelect }) {
  const points = rows.filter(validPoint);
  const center = selected && validPoint(selected)
    ? [Number(selected.latitude), Number(selected.longitude)]
    : [-2.4, 106.2];
  return (
    <div className="citizen-map" style={{ height }}>
      <MapContainer center={center} zoom={8} scrollWheelZoom preferCanvas zoomControl={false}>
        <ZoomControl position="topright" />
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {points.map((row) => (
          <CircleMarker
            key={row.id}
            center={[Number(row.latitude), Number(row.longitude)]}
            radius={selected?.id === row.id ? 8 : 5}
            pathOptions={{ color: "#fff", weight: 1.5, fillColor: riskColorFor(row.risiko), fillOpacity: 0.9 }}
            eventHandlers={{ click: () => onSelect?.(row) }}
          >
            <Popup>
              <strong>{row.nama}</strong><br />
              Wilayah: {[row.kabupaten, row.kecamatan, row.desa].filter(Boolean).join(" · ") || "Belum diisi"}<br />
              Koordinat: {row.latitude}, {row.longitude}<br />
              Kondisi: {row.kondisi || "Belum tersedia"}<br />
              Risiko: {riskLabelFor(row.risiko)}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

function KolongPicker({ rows, value, onChange }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = rows.find((row) => String(row.id) === String(value));
  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("id-ID");
    if (!term) return [];
    return rows.filter((row) => `${row.nama} ${row.kabupaten} ${row.kecamatan}`.toLocaleLowerCase("id-ID").includes(term)).slice(0, 12);
  }, [rows, query]);

  const choose = (row) => {
    onChange(row);
    setQuery(row.nama);
    setOpen(false);
  };
  return (
    <div className="citizen-picker" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
      <input
        role="combobox"
        aria-label="Cari kolong untuk laporan"
        aria-expanded={open}
        aria-controls="citizen-kolong-options"
        placeholder="Cari nama kolong, kabupaten, atau kecamatan..."
        value={open ? query : selected?.nama || ""}
        onFocus={() => { setOpen(true); setQuery(selected?.nama || ""); }}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); if (selected) onChange(null); }}
      />
      {open && query.trim() && (
        <div className="citizen-picker-options" id="citizen-kolong-options" role="listbox" aria-label="Hasil pencarian kolong">
          {matches.length ? matches.map((row) => (
            <button type="button" role="option" key={row.id} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(row)}>
              <strong>{row.nama}</strong><small>{row.kecamatan} · {row.kabupaten}</small>
            </button>
          )) : <p>Tidak ada kolong yang cocok.</p>}
          {matches.length === 12 && <small>Lanjutkan mengetik untuk mempersempit hasil.</small>}
        </div>
      )}
      {selected && <button type="button" className="picker-clear" onClick={() => { onChange(null); setQuery(""); }}>Hapus pilihan kolong</button>}
    </div>
  );
}

export default function CitizenPortal({ user, onLogout }) {
  const [page, setPage] = useState("Beranda");
  const [portalData, setPortalData] = useState(null);
  const data = portalData || emptyPortalData;
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const loading = !loaded;
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [selectedKolong, setSelectedKolong] = useState(null);
  const [report, setReport] = useState(emptyReport);
  const [photo, setPhoto] = useState(null);
  const [sending, setSending] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notificationPosition, setNotificationPosition] = useState(null);
  const [profile, setProfile] = useState(user);
  const [profileForm, setProfileForm] = useState({ nama: user.nama, username: user.username || "", email: user.email, nomor_telepon: user.nomor_telepon || "" });
  const [passwordForm, setPasswordForm] = useState({ current_password: "", new_password: "", confirm: "" });
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const notificationButtonRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      setPortalData(await loadPortalData());
      setError("");
      setLoaded(true);
    } catch (requestError) {
      setError(requestError.message || "Data portal masyarakat gagal dimuat.");
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadPortalData()
      .then((loadedData) => {
        if (active) {
          setPortalData(loadedData);
          setError("");
          setLoaded(true);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message || "Data portal masyarakat gagal dimuat.");
          setLoaded(true);
        }
      });
    return () => { active = false; };
  }, []);

  const positionNotifications = useCallback(() => {
    const button = notificationButtonRef.current;
    if (!button) return;
    const bounds = button.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 32);
    const left = Math.max(16, Math.min(bounds.left + (bounds.width - width) / 2, window.innerWidth - width - 16));
    const top = bounds.bottom + 8;
    setNotificationPosition({ top, left, maxHeight: Math.max(100, Math.min(420, window.innerHeight - top - 16)) });
  }, []);

  useEffect(() => {
    if (!notificationOpen) return undefined;
    window.addEventListener("resize", positionNotifications);
    window.addEventListener("scroll", positionNotifications, true);
    return () => {
      window.removeEventListener("resize", positionNotifications);
      window.removeEventListener("scroll", positionNotifications, true);
    };
  }, [notificationOpen, positionNotifications]);

  const filteredKolong = useMemo(() => data.kolong.filter((row) => {
    const term = search.trim().toLocaleLowerCase("id-ID");
    const matchSearch = !term || `${row.nama} ${row.kabupaten} ${row.kecamatan}`.toLocaleLowerCase("id-ID").includes(term);
    return matchSearch && (!regionFilter || row.kabupaten === regionFilter) && (!riskFilter || row.risiko === riskFilter);
  }), [data.kolong, regionFilter, riskFilter, search]);
  const regions = useMemo(() => [...new Set(data.kolong.map((row) => row.kabupaten).filter(Boolean))].sort(), [data.kolong]);
  const validKolong = useMemo(() => data.kolong.filter(validPoint), [data.kolong]);

  const navigate = (nextPage) => {
    setPage(nextPage);
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submitReport = async (event) => {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      let photoPath = "";
      if (photo) {
        const formData = new FormData();
        formData.append("foto", photo);
        const uploaded = await apiRequest("upload_report_photo", { method: "POST", body: formData });
        photoPath = uploaded.foto_url;
      }
      const payload = {
        ...report,
        kolong_id: report.kolong_id || null,
        latitude: report.latitude || null,
        longitude: report.longitude || null,
        foto_url: photoPath || null,
      };
      await apiRequest("my_reports", { method: "POST", body: payload });
      setReport(emptyReport);
      setPhoto(null);
      await refresh();
      navigate("Riwayat Laporan Saya");
      setNotice("Laporan berhasil dikirim dan menunggu verifikasi administrator.");
    } catch (requestError) {
      setError(requestError.message || "Laporan gagal dikirim.");
    } finally {
      setSending(false);
    }
  };

  const chooseKolong = (row) => {
    setSelectedKolong(row);
    if (row && page === "Buat Laporan") {
      setReport((current) => ({
        ...current,
        kolong_id: String(row.id),
        lokasi_kejadian: current.lokasi_kejadian || `${row.nama}, ${row.kecamatan}, ${row.kabupaten}`,
        latitude: current.latitude || String(row.latitude ?? ""),
        longitude: current.longitude || String(row.longitude ?? ""),
      }));
    }
  };

  const markRead = async (notification) => {
    try {
      await apiRequest("notifications", { method: "PUT", body: { id: notification.id } });
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const updateProfile = async (event) => {
    event.preventDefault();
    setProfileError("");
    setProfileMessage("");
    try {
      const result = await apiRequest("profile", { method: "PUT", body: profileForm });
      setProfile(result.user);
      setProfileMessage(result.message);
    } catch (requestError) {
      setProfileError(requestError.message);
    }
  };

  const updatePassword = async (event) => {
    event.preventDefault();
    setProfileError("");
    setProfileMessage("");
    if (passwordForm.new_password !== passwordForm.confirm) {
      setProfileError("Konfirmasi password tidak sama.");
      return;
    }
    if (passwordForm.new_password.length < 12) {
      setProfileError("Password baru harus memiliki minimal 12 karakter.");
      return;
    }
    try {
      const result = await apiRequest("profile", {
        method: "PUT",
        params: { action: "password" },
        body: { current_password: passwordForm.current_password, new_password: passwordForm.new_password },
      });
      setPasswordForm({ current_password: "", new_password: "", confirm: "" });
      setProfileMessage(result.message);
    } catch (requestError) {
      setProfileError(requestError.message);
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest("notifications", { method: "PUT", body: { all: true } });
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <div className="citizen-shell">
      <aside className="citizen-sidebar">
        <div className="citizen-brand"><span>◈</span><div><strong>Smart-Kolong</strong><small>Portal Masyarakat</small></div></div>
        <nav className="citizen-nav" aria-label="Menu masyarakat">
          {menu.map(([label, icon]) => (
            <button type="button" className={page === label ? "active" : ""} key={label} onClick={() => navigate(label)}>
              <span aria-hidden="true">{icon}</span>{label}
            </button>
          ))}
        </nav>
        <div className="citizen-sidebar-note"><strong>Keselamatan bersama</strong><p>Laporkan kondisi yang memerlukan pemeriksaan. Laporan akan ditinjau sebelum ditampilkan sebagai informasi resmi.</p></div>
      </aside>

      <main className="citizen-main">
        <header className="citizen-header">
          <div><small>SMART-KOLONG / MASYARAKAT</small><h1>{page}</h1></div>
          <div className="citizen-header-actions">
            <button
              ref={notificationButtonRef}
              className="citizen-bell"
              type="button"
              aria-label={`Notifikasi saya, ${data.unread || 0} belum dibaca`}
              aria-expanded={notificationOpen}
              onClick={() => {
                if (notificationOpen) setNotificationOpen(false);
                else { positionNotifications(); setNotificationOpen(true); }
              }}
            >♧{data.unread > 0 && <span>{data.unread}</span>}</button>
            <button className="citizen-user" type="button" onClick={() => navigate("Profil Saya")}><span>{profile.nama?.slice(0, 1).toUpperCase()}</span><strong>{profile.nama}</strong></button>
            <button className="citizen-logout" type="button" onClick={async () => { try { await onLogout(); } catch (logoutError) { setError(logoutError.message); } }}>Keluar</button>
          </div>
          {notificationOpen && notificationPosition && createPortal(
            <div className="citizen-notifications" style={{ top: notificationPosition.top, left: notificationPosition.left, maxHeight: notificationPosition.maxHeight }}>
              <header><strong>Notifikasi saya</strong><button type="button" onClick={markAllRead}>Tandai dibaca</button></header>
              {data.notifications.length ? data.notifications.map((item) => (
                <button type="button" className={item.read_at ? "" : "unread"} key={item.id} onClick={() => markRead(item)}>
                  <strong>{item.judul}</strong><span>{item.pesan}</span><small>{dateLabel(item.created_at)}</small>
                </button>
              )) : <p>Belum ada notifikasi.</p>}
            </div>,
            document.body,
          )}
        </header>

        {error && <div className="citizen-alert error" role="alert">{error}<button type="button" aria-label="Coba lagi" onClick={() => { void refresh(); }}>↻</button></div>}
        {notice && <div className="citizen-alert success" role="status">{notice}<button type="button" onClick={() => setNotice("")}>×</button></div>}
        {loading && <div className="citizen-loading">Memuat informasi dari database...</div>}

        {!loading && page === "Beranda" && (
          <CitizenHome
            user={profile}
            summary={data.summary}
            risk={data.risk}
            highRisk={data.high_risk}
            information={data.information}
            kolong={validKolong}
            onNavigate={navigate}
            onSelectKolong={(row) => { chooseKolong(row); navigate("Informasi Kolong"); }}
          />
        )}
        {!loading && page === "Peta Sebaran Kolong" && (
          <section className="citizen-panel">
            <div className="citizen-panel-heading"><div><h2>Peta sebaran kolong</h2><p>{number(validKolong.length)} titik berkoordinat dari database</p></div></div>
            <div className="citizen-filter-row"><input aria-label="Cari lokasi kolong" placeholder="Cari nama atau kecamatan..." value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Filter kabupaten" value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}><option value="">Semua kabupaten</option>{regions.map((region) => <option key={region}>{region}</option>)}</select><select aria-label="Filter risiko" value={riskFilter} onChange={(event) => setRiskFilter(event.target.value)}><option value="">Semua risiko</option>{Object.keys(riskColors).map((risk) => <option key={risk}>{risk}</option>)}</select></div>
            <CitizenMap rows={filteredKolong} height="min(64vh, 590px)" selected={selectedKolong} onSelect={setSelectedKolong} />
            <RiskLegend />
          </section>
        )}
        {!loading && page === "Informasi Kolong" && (
          <section className="citizen-panel">
            <div className="citizen-panel-heading"><div><h2>Informasi kolong</h2><p>Informasi berikut bersumber dari data yang tersedia. Risiko “Belum dinilai” tidak berarti aman.</p></div></div>
            <div className="citizen-filter-row"><input aria-label="Cari kolong" placeholder="Cari nama, kabupaten, atau kecamatan..." value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Filter kabupaten kolong" value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}><option value="">Semua kabupaten</option>{regions.map((region) => <option key={region}>{region}</option>)}</select><select aria-label="Filter risiko kolong" value={riskFilter} onChange={(event) => setRiskFilter(event.target.value)}><option value="">Semua risiko</option>{Object.keys(riskColors).map((risk) => <option key={risk}>{risk}</option>)}</select></div>
            <div className="citizen-lake-list">{filteredKolong.slice(0, 30).map((row) => <button type="button" className="citizen-lake-card" key={row.id} onClick={() => setSelectedKolong(row)}>
              <span className="risk-marker" style={{ background: riskColorFor(row.risiko) }} />
              <span><strong>{row.nama}</strong><small>{row.kecamatan} · {row.kabupaten}</small><small>Kondisi: {row.kondisi || "Belum tersedia"}</small></span>
              <b>{riskLabelFor(row.risiko)}</b>
            </button>)}{filteredKolong.length > 30 && <p className="citizen-muted">Menampilkan 30 dari {number(filteredKolong.length)} hasil. Persempit pencarian untuk menemukan lokasi lain.</p>}{!filteredKolong.length && <p className="citizen-empty">Tidak ada kolong yang sesuai dengan filter.</p>}</div>
            {selectedKolong && <div className="citizen-detail"><button className="citizen-close" type="button" onClick={() => setSelectedKolong(null)} aria-label="Tutup detail">×</button><h3>{selectedKolong.nama}</h3><p>{selectedKolong.kecamatan} · {selectedKolong.kabupaten}</p><p>Kondisi: {selectedKolong.kondisi || "Belum tersedia"} · Risiko: {selectedKolong.risiko || "Belum dinilai"}</p><p>{selectedKolong.deskripsi || "Belum ada deskripsi tambahan yang dipublikasikan."}</p>{selectedKolong.foto_url && <img src={selectedKolong.foto_url} alt={`Dokumentasi ${selectedKolong.nama}`} />}{validPoint(selectedKolong) && <CitizenMap rows={[selectedKolong]} selected={selectedKolong} height="220px" />}</div>}
            <h3 className="citizen-subheading">Potensi pemanfaatan yang dipublikasikan</h3>
            <div className="citizen-potential-list">{data.potentials.length ? data.potentials.slice(0, 8).map((item) => <article key={item.id}><strong>{item.nama}</strong><span>{item.jenis} · {item.kolong_nama || "Lokasi belum ditentukan"}</span><p>{item.deskripsi || "Belum ada keterangan tambahan."}</p></article>) : <p className="citizen-empty">Belum ada potensi pemanfaatan yang dipublikasikan.</p>}</div>
          </section>
        )}
        {!loading && page === "Informasi Keselamatan" && <SafetyPage safety={data.safety} risk={data.risk} />}
        {!loading && page === "Buat Laporan" && (
          <section className="citizen-panel">
            <div className="citizen-panel-heading"><div><h2>Laporkan kondisi kolong</h2><p>Identitas pelapor diambil dari akun Anda. Risiko kolong tidak diubah otomatis.</p></div></div>
            <form className="citizen-form" onSubmit={submitReport}>
              <label>Nama pelapor<input value={profile.nama} readOnly /></label>
              <label>Nomor kontak<input value={profile.nomor_telepon || "Tambahkan nomor melalui Profil Saya"} readOnly /></label>
              <label className="field-wide">Kolong terkait (opsional)<KolongPicker rows={data.kolong} value={report.kolong_id} onChange={(row) => { setReport((current) => ({ ...current, kolong_id: row ? String(row.id) : "" })); if (row) chooseKolong(row); }} /></label>
              <label>Jenis kejadian<select value={report.jenis_kejadian} onChange={(event) => setReport({ ...report, jenis_kejadian: event.target.value })}>{incidentTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
              <label>Tanggal kejadian<input type="date" value={report.tanggal_kejadian} onChange={(event) => setReport({ ...report, tanggal_kejadian: event.target.value })} required /></label>
              <label className="field-wide">Judul laporan<input value={report.judul} maxLength="180" onChange={(event) => setReport({ ...report, judul: event.target.value })} required /></label>
              <label className="field-wide">Lokasi kejadian<input value={report.lokasi_kejadian} maxLength="255" onChange={(event) => setReport({ ...report, lokasi_kejadian: event.target.value })} required /></label>
              <label>Latitude (opsional)<input type="number" step="any" min="-90" max="90" value={report.latitude} onChange={(event) => setReport({ ...report, latitude: event.target.value })} /></label>
              <label>Longitude (opsional)<input type="number" step="any" min="-180" max="180" value={report.longitude} onChange={(event) => setReport({ ...report, longitude: event.target.value })} /></label>
              <label className="field-wide">Deskripsi kejadian<textarea rows="5" maxLength="20000" value={report.deskripsi} onChange={(event) => setReport({ ...report, deskripsi: event.target.value })} required /></label>
              <label className="field-wide">Foto dokumentasi (JPG, PNG, WebP; maksimal 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPhoto(event.target.files?.[0] || null)} /></label>
              <p className="citizen-form-note">Laporan baru berstatus Menunggu dan hanya menjadi informasi terverifikasi setelah diperiksa administrator.</p>
              <button className="citizen-primary field-wide" disabled={sending}>{sending ? "Mengirim laporan..." : "Kirim laporan"}</button>
            </form>
          </section>
        )}
        {!loading && page === "Riwayat Laporan Saya" && (
          <section className="citizen-panel">
            <div className="citizen-panel-heading"><div><h2>Riwayat laporan saya</h2><p>Hanya laporan yang dikirim dari akun ini yang ditampilkan.</p></div><strong>{number(data.reports.length)} laporan</strong></div>
            {data.reports.length ? <div className="citizen-report-list">{data.reports.map((item) => <article key={item.id}><div className="citizen-report-title"><div><strong>{item.judul}</strong><small>{item.jenis_kejadian || "Jenis kejadian belum diisi"} · {item.lokasi_kejadian}</small><small>Dikirim {dateLabel(item.tanggal_laporan)} · Kejadian {dateLabel(item.tanggal_kejadian)}</small></div><span className={`status-pill ${item.status === "Selesai" ? "done" : item.status === "Diproses" ? "progress" : "pending"}`}>{item.status}</span></div>{item.kolong_nama && <p>Kolong terkait: {item.kolong_nama}</p>}{item.foto_url && <a href={photoUrl(item.foto_url)} target="_blank" rel="noreferrer">Lihat foto dokumentasi</a>}{item.tanggapan_admin && <div className="admin-response"><strong>Tanggapan administrator</strong><p>{item.tanggapan_admin}</p></div>}{Number(item.terverifikasi) === 1 && <small className="verified-note">Informasi telah diverifikasi administrator.</small>}</article>)}</div> : <p className="citizen-empty">Anda belum mengirim laporan. Gunakan menu Buat Laporan untuk menyampaikan kondisi.</p>}
          </section>
        )}
        {!loading && page === "Profil Saya" && (
          <div className="citizen-profile-grid">
            <form className="citizen-panel citizen-form profile-form" onSubmit={updateProfile}>
              <div className="citizen-panel-heading"><div><h2>Profil saya</h2><p>Perbarui informasi kontak akun.</p></div></div>
              <label>Nama lengkap<input value={profileForm.nama} onChange={(event) => setProfileForm({ ...profileForm, nama: event.target.value })} maxLength="120" required /></label>
              <label>Username<input value={profileForm.username} onChange={(event) => setProfileForm({ ...profileForm, username: event.target.value })} minLength="3" maxLength="80" required /></label>
              <label>Email<input type="email" value={profileForm.email} onChange={(event) => setProfileForm({ ...profileForm, email: event.target.value })} maxLength="190" required /></label>
              <label>Nomor telepon<input type="tel" value={profileForm.nomor_telepon} onChange={(event) => setProfileForm({ ...profileForm, nomor_telepon: event.target.value })} maxLength="40" /></label>
              <button className="citizen-primary">Simpan profil</button>
            </form>
            <form className="citizen-panel citizen-form profile-form" onSubmit={updatePassword}>
              <div className="citizen-panel-heading"><div><h2>Ubah password</h2><p>Password baru minimal 12 karakter.</p></div></div>
              <label>Password saat ini<input type="password" autoComplete="current-password" value={passwordForm.current_password} onChange={(event) => setPasswordForm({ ...passwordForm, current_password: event.target.value })} required /></label>
              <label>Password baru<input type="password" autoComplete="new-password" value={passwordForm.new_password} onChange={(event) => setPasswordForm({ ...passwordForm, new_password: event.target.value })} minLength="12" required /></label>
              <label>Konfirmasi password<input type="password" autoComplete="new-password" value={passwordForm.confirm} onChange={(event) => setPasswordForm({ ...passwordForm, confirm: event.target.value })} minLength="12" required /></label>
              <button className="citizen-primary">Perbarui password</button>
            </form>
            {(profileMessage || profileError) && <p className={profileError ? "citizen-alert error" : "citizen-alert success"} role={profileError ? "alert" : "status"}>{profileError || profileMessage}</p>}
          </div>
        )}

        <footer className="citizen-footer">© 2026 Smart-Kolong · Informasi risiko mengikuti penilaian yang tercatat.</footer>
      </main>
    </div>
  );
}

function CitizenHome({ user, summary, risk, highRisk, information, kolong, onNavigate, onSelectKolong }) {
  return (
    <div className="citizen-home">
      <section className="citizen-welcome">
        <div><span>PORTAL MASYARAKAT</span><h2>Halo, {user.nama}.</h2><p>Pantau informasi kolong dan laporkan kondisi yang perlu diperiksa.</p><button className="citizen-primary" onClick={() => onNavigate("Buat Laporan")}>Laporkan kondisi kolong <b>→</b></button></div>
        <div className="welcome-mark" aria-hidden="true">⌖</div>
      </section>
      <section className="citizen-stats">
        <article><span>◇</span><small>Kolong terdaftar</small><strong>{number(summary.kolong)}</strong></article>
        <article className="risk-high"><span>!</span><small>Risiko tinggi</small><strong>{number(risk.Tinggi)}</strong></article>
        <article className="risk-medium"><span>△</span><small>Risiko sedang</small><strong>{number(risk.Sedang)}</strong></article>
        <article><span>✓</span><small>Laporan terverifikasi</small><strong>{number(summary.laporan_terverifikasi)}</strong></article>
      </section>
      <div className="citizen-dashboard-grid">
        <section className="citizen-panel citizen-home-map">
          <div className="citizen-panel-heading"><div><h2>Peta sebaran</h2><p>Lokasi berkoordinat dari database</p></div><button type="button" onClick={() => onNavigate("Peta Sebaran Kolong")}>Buka peta →</button></div>
          <CitizenMap rows={kolong} height="310px" onSelect={onSelectKolong} />
          <RiskLegend />
        </section>
        <section className="citizen-panel citizen-home-safety">
          <div className="citizen-panel-heading"><div><h2>Peringatan keselamatan</h2><p>Kolong berisiko tinggi yang sudah dinilai</p></div><button type="button" onClick={() => onNavigate("Informasi Keselamatan")}>Lihat semua</button></div>
          {highRisk.length ? highRisk.map((row) => <button className="citizen-alert-row" type="button" key={row.id} onClick={() => onSelectKolong(row)}><i /><span><strong>{row.nama}</strong><small>{row.kecamatan} · {row.kabupaten}</small></span><b>Tinggi</b></button>) : <p className="citizen-empty">Belum ada kolong dengan klasifikasi risiko tinggi pada data saat ini.</p>}
          <h3 className="citizen-subheading">Informasi terbaru</h3>
          {information.length ? information.map((item) => <article className="citizen-info-mini" key={item.id}><span>{item.tingkat}</span><strong>{item.judul}</strong><small>{dateLabel(item.published_at)}</small></article>) : <p className="citizen-empty">Belum ada informasi keselamatan yang dipublikasikan.</p>}
        </section>
      </div>
    </div>
  );
}

function SafetyPage({ safety, risk }) {
  const verified = safety?.verified_reports || [];
  const information = safety?.information || [];
  return (
    <section className="citizen-panel safety-page">
      <div className="citizen-panel-heading"><div><h2>Informasi keselamatan</h2><p>Hanya informasi resmi administrator dan laporan yang telah diverifikasi yang ditampilkan sebagai fakta.</p></div></div>
      <div className="safety-risk-summary">{["Tinggi", "Sedang", "Rendah", "Belum dinilai"].map((item) => <article key={item} style={{ borderTopColor: riskColors[item] }}><small>Risiko {item}</small><strong>{number(risk[item])}</strong></article>)}</div>
      <h3 className="citizen-subheading">Imbauan dan informasi resmi</h3>
      {information.length ? information.map((item) => <article className="safety-info-card" key={item.id}><span className={`severity severity-${item.tingkat.toLowerCase()}`}>{item.tingkat}</span><h3>{item.judul}</h3><p>{item.isi}</p><small>{dateLabel(item.published_at)}</small></article>) : <p className="citizen-empty">Belum ada imbauan keselamatan yang dipublikasikan.</p>}
      <h3 className="citizen-subheading">Laporan yang sudah diverifikasi</h3>
      {verified.length ? verified.map((item) => <article className="verified-report-card" key={item.id}><strong>{item.judul}</strong><small>{item.jenis_kejadian || "Kejadian keselamatan"} · {item.lokasi_kejadian} · {dateLabel(item.tanggal_laporan)}</small><p>{item.deskripsi}</p>{item.tanggapan_admin && <blockquote>{item.tanggapan_admin}</blockquote>}</article>) : <p className="citizen-empty">Belum ada laporan yang ditandai terverifikasi oleh administrator. Laporan menunggu tidak ditampilkan sebagai fakta kondisi lapangan.</p>}
      <div className="safety-advisory"><strong>Imbauan umum</strong><p>Jangan berenang atau mendekati tebing kolong tanpa izin dan pengawasan. Kondisi risiko yang belum dinilai bukan berarti aman. Jika melihat kondisi berbahaya, gunakan menu Buat Laporan.</p></div>
    </section>
  );
}

function RiskLegend() {
  return <div className="citizen-risk-legend">{Object.entries(riskColors).map(([label, color]) => <span key={label}><i style={{ background: color }} />Risiko {label}</span>)}</div>;
}

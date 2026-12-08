import { useState } from "react";
import "./Auth.css";

const emptyForm = {
  nama: "",
  username: "",
  email: "",
  nomor_telepon: "",
  identity: "",
  password: "",
  password_confirm: "",
};

export default function AuthPage({ onLogin, onRegister, initialError = "" }) {
  const [registering, setRegistering] = useState(false);
  const [values, setValues] = useState(emptyForm);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  const change = (event) => {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError("");
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (registering && values.password !== values.password_confirm) {
      setError("Konfirmasi password tidak sama.");
      return;
    }
    if (registering && values.password.length < 12) {
      setError("Password harus memiliki minimal 12 karakter.");
      return;
    }
    if (registering && !/^[a-z0-9._-]{3,80}$/i.test(values.username.trim())) {
      setError("Username harus 3–80 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.");
      return;
    }

    setBusy(true);
    try {
      if (registering) {
        await onRegister({
          nama: values.nama.trim(),
          username: values.username.trim(),
          email: values.email.trim(),
          nomor_telepon: values.nomor_telepon.trim(),
          password: values.password,
        });
      } else {
        await onLogin({ identity: values.identity.trim(), password: values.password });
      }
    } catch (requestError) {
      setError(requestError.message || "Permintaan gagal. Silakan coba kembali.");
    } finally {
      setBusy(false);
    }
  };

  const switchMode = () => {
    setRegistering((current) => !current);
    setValues(emptyForm);
    setError("");
  };

  return (
    <main className="auth-page">
      <section className="auth-aside" aria-label="Smart-Kolong">
        <div className="auth-brand">
          <span className="auth-brand-mark" aria-hidden="true">◈</span>
          <span><strong>Smart-Kolong</strong><small>Geospatial Monitoring</small></span>
        </div>
        <div className="auth-aside-copy">
          <span className="auth-eyebrow">KEPULAUAN BANGKA BELITUNG</span>
          <h1>Informasi kolong, untuk lingkungan yang lebih aman.</h1>
          <p>Kenali sebaran kolong, baca informasi keselamatan resmi, dan sampaikan kondisi yang perlu diperiksa.</p>
        </div>
        <p className="auth-aside-foot">Sistem Informasi Geospasial Monitoring Kolong Bekas Tambang</p>
      </section>

      <section className="auth-form-side">
        <form className="auth-card" onSubmit={submit}>
          <span className="auth-form-kicker">{registering ? "AKUN MASYARAKAT" : "PORTAL SMART-KOLONG"}</span>
          <h2>{registering ? "Buat akun masyarakat" : "Selamat datang"}</h2>
          <p className="auth-intro">
            {registering
              ? "Daftar untuk menyampaikan laporan dan memantau tindak lanjutnya."
              : "Masuk dengan akun administrator atau akun masyarakat Anda."}
          </p>

          {registering ? (
            <>
              <label>Nama lengkap<input name="nama" autoComplete="name" value={values.nama} onChange={change} maxLength="120" required /></label>
              <label>Username<input name="username" autoComplete="username" value={values.username} onChange={change} minLength="3" maxLength="80" required /></label>
              <label>Email<input name="email" type="email" autoComplete="email" value={values.email} onChange={change} maxLength="190" required /></label>
              <label>Nomor telepon <span className="auth-optional">(opsional)</span><input name="nomor_telepon" type="tel" autoComplete="tel" value={values.nomor_telepon} onChange={change} maxLength="40" /></label>
              <label>Password<input name="password" type="password" autoComplete="new-password" value={values.password} onChange={change} minLength="12" maxLength="200" required /></label>
              <label>Konfirmasi password<input name="password_confirm" type="password" autoComplete="new-password" value={values.password_confirm} onChange={change} minLength="12" maxLength="200" required /></label>
              <small className="auth-password-hint">Gunakan minimal 12 karakter. Password disimpan dalam bentuk hash.</small>
            </>
          ) : (
            <>
              <label>Email atau username<input name="identity" autoComplete="username" value={values.identity} onChange={change} required /></label>
              <label>Password<input name="password" type="password" autoComplete="current-password" value={values.password} onChange={change} required /></label>
            </>
          )}

          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? "Memproses..." : registering ? "Daftar sebagai masyarakat" : "Masuk"}
          </button>
          <p className="auth-switch">
            {registering ? "Sudah memiliki akun?" : "Belum memiliki akun masyarakat?"}{" "}
            <button type="button" onClick={switchMode}>{registering ? "Masuk" : "Daftar"}</button>
          </p>
        </form>
      </section>
    </main>
  );
}

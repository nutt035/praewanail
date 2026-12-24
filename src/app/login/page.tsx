"use client";

import { useState, useEffect } from "react";
import { KeyRound, Loader2, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase-browser";

const DEFAULT_EMAIL = "nuttakankhu@gmail.com";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState(DEFAULT_EMAIL);
  const [otp, setOtp] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("admin_login_email");
    if (saved) setEmail(saved);
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "unauthorized") {
      setError("อีเมลนี้ยังไม่ได้รับสิทธิ์เข้าใช้งานระบบจัดการร้าน");
    }
  }, []);

  async function sendOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("กรุณากรอกอีเมลให้ถูกต้อง");
      return;
    }

    setSending(true);
    setError("");

    try {
      localStorage.setItem("admin_login_email", cleanEmail);
      const { error: sendError } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (sendError) {
        setError("ส่งรหัสไม่สำเร็จ (ตรวจสอบว่าอีเมลนี้ถูกเพิ่มในระบบแล้ว หรือรอสักครู่แล้วลองใหม่)");
        return;
      }

      setOtp("");
      setEmailSent(true);
    } catch {
      setError("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSending(false);
    }
  }

  async function verifyOtp(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(otp)) return;

    const cleanEmail = email.trim().toLowerCase();
    setVerifying(true);
    setError("");

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: otp,
        type: "email",
      });

      if (verifyError || data.user?.email?.toLowerCase() !== cleanEmail) {
        await supabase.auth.signOut();
        setError("รหัสไม่ถูกต้องหรือหมดอายุ กรุณาใช้รหัสล่าสุดจากอีเมล");
        return;
      }

      router.replace("/admin");
      router.refresh();
    } catch {
      setError("ตรวจสอบรหัสไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-[#FFF8FA] p-4 text-[#2C1E23]">
      <div className="relative w-full max-w-sm">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF0F4] border border-[#FCD6DF] text-[#D4496B] shadow-2xs">
            <Sparkles size={24} />
          </div>
          <h1 className="text-xl font-semibold text-[#2C1E23]">Antoinette Nail</h1>
          <p className="mt-1 text-xs text-[#825B66]">ระบบจัดการร้าน (Admin)</p>
        </div>

        <section className="rounded-2xl border border-[#FAD4DF] bg-white p-6 shadow-2xs">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF0F4] border border-[#FCD6DF]">
              <ShieldCheck size={18} className="text-[#D4496B]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#2C1E23]">เข้าสู่ระบบเจ้าของร้าน</h2>
              <p className="text-[11px] text-[#825B66]">ยืนยันด้วยรหัส 6 หลักจากอีเมล</p>
            </div>
          </div>

          {!emailSent ? (
            <form onSubmit={sendOtp} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="mb-1.5 block text-xs font-medium text-[#2C1E23]">
                  อีเมลผู้ดูแลระบบ
                </label>
                <div className="relative">
                  <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#825B66]" />
                  <input
                    id="admin-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError("");
                    }}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-[#FAD4DF] bg-[#FFF8FA] py-3 pl-9 pr-3.5 text-xs font-medium text-[#2C1E23] outline-none transition-all placeholder:text-[#B89DA4] focus:border-[#E86A82] focus:ring-1 focus:ring-[#E86A82]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={sending || !email.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E86A82] py-3 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#D95770] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                {sending ? "กำลังส่งรหัส..." : "ส่งรหัส 6 หลักทางอีเมล"}
              </button>
            </form>
          ) : (
            <form onSubmit={verifyOtp}>
              <p className="mb-3 rounded-xl bg-[#FFF0F4] border border-[#FCD6DF] px-3 py-2 text-[11px] text-[#684550]">
                ส่งรหัสไปที่: <strong className="text-[#2C1E23]">{email.trim().toLowerCase()}</strong>
              </p>
              <label htmlFor="owner-otp" className="mb-2 block text-xs font-medium text-[#2C1E23]">
                รหัสยืนยัน 6 หลัก
              </label>
              <div className="relative">
                <KeyRound size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#D4496B]" />
                <input
                  id="owner-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  value={otp}
                  onChange={(event) => {
                    setOtp(event.target.value.replace(/\D/g, "").slice(0, 6));
                    setError("");
                  }}
                  placeholder="000000"
                  className="w-full rounded-xl border border-[#FAD4DF] bg-[#FFF8FA] py-3 pl-11 pr-4 text-center font-mono text-2xl tracking-[0.35em] text-[#2C1E23] outline-none transition-all placeholder:text-[#D6BCC2] focus:border-[#E86A82] focus:ring-1 focus:ring-[#E86A82]"
                />
              </div>

              <button
                type="submit"
                disabled={verifying || otp.length !== 6}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#E86A82] py-3 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#D95770] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {verifying ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                {verifying ? "กำลังตรวจสอบ..." : "ยืนยันและเข้าสู่หน้าจัดการ"}
              </button>

              <div className="mt-4 flex items-center justify-between gap-3 text-xs">
                <button type="button" onClick={() => sendOtp()} disabled={sending} className="font-medium text-[#D4496B] disabled:opacity-50">
                  {sending ? "กำลังส่ง..." : "ส่งรหัสใหม่"}
                </button>
                <button type="button" onClick={() => { setEmailSent(false); setOtp(""); setError(""); }} className="text-[#825B66] hover:text-[#2C1E23]">
                  เปลี่ยนอีเมล
                </button>
              </div>
            </form>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-600">
              ⚠️ {error}
            </div>
          )}

          <p className="mt-5 text-center text-[10px] leading-4 text-[#825B66]">
            เมื่อเข้าสู่ระบบแล้ว อุปกรณ์นี้จะจำการเข้าสู่ระบบไว้สูงสุด 30 วัน
          </p>
        </section>

        <p className="mt-6 text-center text-xs text-[#B89DA4]">© 2026 Antoinette Nail</p>
      </div>
    </main>
  );
}

"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import liff from "@line/liff";
import { supabase } from "@/lib/supabase-browser";
import { ShopSettings, Promotion, settingsToMap, DEFAULT_SETTINGS, getDepositAmount, getOpenClose, isClosedDay, PUBLIC_SHOP_SETTING_KEYS } from "@/lib/types";
import {
  Sparkles, ChevronLeft, ChevronRight, Check, Clock,
  CalendarDays, User, Phone, FileText, Loader2, ArrowRight, AlertCircle
} from "lucide-react";
import { useRouter } from "next/navigation";
import toast, { Toaster } from "react-hot-toast";

const STEPS = ["โปรโมชั่น", "วัน-เวลา", "ข้อมูลติดต่อ", "ยืนยันการจอง"];
const THAI_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const THAI_DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

const DEFAULT_DURATION = 120; // 120 นาที เป็นค่าเริ่มต้นในการบล็อคปฏิทิน

export default function BookingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);

  const [settings, setSettings] = useState<Record<string, string>>(DEFAULT_SETTINGS);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [promotionId, setPromotionId] = useState<string | null>(null);
  const [activePromotion, setActivePromotion] = useState<Promotion | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [dayBookingCounts, setDayBookingCounts] = useState<Record<number, number>>({});
  const [blockedSlotsMap, setBlockedSlotsMap] = useState<Record<string, Set<string>>>({});
  const [lineUserId, setLineUserId] = useState<string | null>(null);
  const [lineDisplayName, setLineDisplayName] = useState<string>("");
  const [linePictureUrl, setLinePictureUrl] = useState<string | null>(null);
  const [lineLoading, setLineLoading] = useState(false);
  const [skipLineLogin, setSkipLineLogin] = useState(false);
  const liffInitialized = useRef(false);
  const depositAmount = getDepositAmount(settings);

  async function syncLiffProfile() {
    let profile: { userId?: string; sub?: string; displayName?: string; name?: string; pictureUrl?: string; picture?: string } | null = null;
    try {
      profile = await liff.getProfile();
    } catch {
      profile = liff.getDecodedIDToken();
    }
    const uid = profile?.userId || profile?.sub;
    if (!uid) return;
    const dName = profile?.displayName || profile?.name || "";
    const pic = profile?.pictureUrl || profile?.picture || null;
    setLineUserId(uid);
    setLineDisplayName(dName);
    setLinePictureUrl(pic);

    const { data: existingCust } = await supabase
      .from("customers")
      .select("name, phone")
      .eq("line_id", uid)
      .limit(1)
      .maybeSingle();

    if (existingCust) {
      if (existingCust.name) setName((prev) => prev || existingCust.name);
      if (existingCust.phone) setPhone((prev) => prev || existingCust.phone);
    } else if (dName) {
      setName((prev) => prev || dName);
    }
  }

  async function handleLineLogin() {
    const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID;
    if (!liffId) {
      toast.error("ระบบ LINE Login ยังไม่พร้อมใช้งาน");
      return;
    }
    try {
      setLineLoading(true);
      if (!liffInitialized.current) {
        liffInitialized.current = true;
        await liff.init({ liffId });
      }
      if (!liff.isLoggedIn()) {
        sessionStorage.setItem("liff_return_to", window.location.pathname + window.location.search);
        liff.login();
        return;
      }
      await syncLiffProfile();
    } catch (err) {
      console.error("LIFF login failed:", err);
      liffInitialized.current = false;
      toast.error("ไม่สามารถเชื่อมต่อ LINE ได้ กรุณาลองใหม่หรือกรอกข้อมูลเอง");
    } finally {
      setLineLoading(false);
    }
  }

  useEffect(() => {
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const promoId = params.get("promo");
      const notesParam = params.get("notes");
      if (notesParam) setNotes(notesParam);

      const [{ data: setData }, { data: promoData }] = await Promise.all([
        supabase.from("shop_settings").select("*").in("key", [...PUBLIC_SHOP_SETTING_KEYS]),
        supabase.from("promotions").select("*").eq("is_active", true),
      ]);

      // กรองโปรโมชั่นที่หมดอายุออก
      const today = new Date().toISOString().split("T")[0];
      const activePromos = ((promoData as Promotion[]) || []).filter(p => {
        if (p.valid_from && p.valid_from > today) return false;
        if (p.valid_to && p.valid_to < today) return false;
        return true;
      });
      setPromotions(activePromos);

      if (setData && setData.length > 0) setSettings({ ...DEFAULT_SETTINGS, ...settingsToMap(setData as ShopSettings[]) });

      if (promoId) {
        const { data: promo } = await supabase.from("promotions").select("*").eq("id", promoId).single();
        if (promo) {
          const promoData = promo as Promotion;
          // ตรวจสอบว่าโปรโมชั่นยังไม่หมดอายุ
          const isExpired = (promoData.valid_from && promoData.valid_from > today) || 
                            (promoData.valid_to && promoData.valid_to < today);
          if (!isExpired && promoData.is_active) {
            setPromotionId(promoId);
            setActivePromotion(promoData);
          } else {
            toast.error("โปรโมชั่นนี้หมดอายุแล้วค่ะ");
          }
        }
      }

      setLoading(false);

      const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID;
      if (liffId && !liffInitialized.current) {
        liffInitialized.current = true;
        liff.init({ liffId })
          .then(() => {
            if (liff.isLoggedIn()) {
              syncLiffProfile();
            }
          })
          .catch((err) => {
            console.error("LIFF init error:", err);
            liffInitialized.current = false;
          });
      }
    })();
  }, []);

  // Fetch booking counts and blocked slots for calendar (with +07:00 offset)
  useEffect(() => {
    (async () => {
      const pad = (n: number) => String(n).padStart(2, "0");
      const startStr = `${calYear}-${pad(calMonth + 1)}-01T00:00:00+07:00`;
      const lastDay = new Date(calYear, calMonth + 1, 0).getDate();
      const endStr = `${calYear}-${pad(calMonth + 1)}-${pad(lastDay)}T23:59:59+07:00`;
      const { data } = await supabase.from("bookings").select("start_time, end_time").gte("start_time", startStr).lte("start_time", endStr).neq("status", "cancelled");

      const counts: Record<number, number> = {};
      const blockedMap: Record<string, Set<string>> = {};

      (data || []).forEach((b: any) => {
        const startDate = new Date(b.start_time);
        const endDate = new Date(b.end_time);
        const d = startDate.getDate();
        counts[d] = (counts[d] || 0) + 1;

        // คำนวณ Slot ที่ถูกจองไปแล้ว
        const dateStr = `${calYear}-${pad(calMonth + 1)}-${pad(d)}`;
        if (!blockedMap[dateStr]) blockedMap[dateStr] = new Set();

        let curr = new Date(startDate.getTime());
        while (curr < endDate) {
          const hours = String(curr.getHours()).padStart(2, "0");
          const mins = String(curr.getMinutes()).padStart(2, "0");
          blockedMap[dateStr].add(`${hours}:${mins}`);
          curr = new Date(curr.getTime() + 30 * 60000); // +30 mins
        }
      });
      setDayBookingCounts(counts);
      setBlockedSlotsMap(blockedMap);
    })();
  }, [calMonth, calYear]);

  const getCapacityForDay = (dateObj: Date) => {
    const dow = dateObj.getDay();
    if (dow === 0 || dow === 6) {
      return Number(settings.weekend_max_bookings || settings.max_bookings_per_day || 10);
    }
    return Number(settings.weekday_max_bookings || settings.max_bookings_per_day || 8);
  };

  function selectPromotion(promo: Promotion) {
    if (promotionId === promo.id) {
      setPromotionId(null);
      setActivePromotion(null);
    } else {
      setPromotionId(promo.id);
      setActivePromotion(promo);
    }
  }

  // --- กรองช่วงเวลา ---
  const selectedDateObj = date ? new Date(date + "T00:00:00") : null;
  const { openTime: openH_str, closeTime: closeH_str } = selectedDateObj
    ? getOpenClose(selectedDateObj, settings)
    : { openTime: settings.weekday_open_time || settings.open_time || "09:00", closeTime: settings.weekday_close_time || settings.close_time || "20:00" };

  const [openH, openM] = openH_str.split(":").map(Number);
  const [closeH, closeM] = closeH_str.split(":").map(Number);
  const closeTotalMins = closeH * 60 + closeM;

  const timeSlots: string[] = [];
  const now = new Date();
  const isToday = date === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const currentHour = now.getHours();
  const currentMin = now.getMinutes();

  // เวลาที่ใช้จองเสมอ คือ DEFAULT_DURATION
  const totalDuration = DEFAULT_DURATION;

  for (let h = openH; h <= closeH; h++) {
    const mins = ["00", "30"];
    for (const m_str of mins) {
      const m = parseInt(m_str);
      const startTotalMins = h * 60 + m;

      // 1. เช็คว่าอยู่ในช่วงเวลาเปิดร้าน
      if (startTotalMins < (openH * 60 + openM)) continue;
      if (startTotalMins >= closeTotalMins) continue;

      // 2. เวลาเริ่ม + เวลาทำ ต้องไม่เกินเวลาปิดร้าน
      if ((startTotalMins + totalDuration) > closeTotalMins) continue;

      // 3. เช็คเวลาที่ผ่านไปแล้ว (กรณีจองวันนี้ เผื่อเวลาเตรียมตัว 30 นาที)
      if (isToday && startTotalMins <= (currentHour * 60 + currentMin + 30)) continue;

      // 4. Smart Gap Closing (ตรวจสอบว่าช่วงเวลาทั้งหมดว่างหรือไม่)
      let isOverlap = false;
      for (let offset = 0; offset < totalDuration; offset += 30) {
        const checkTotalMins = startTotalMins + offset;
        const checkH = Math.floor(checkTotalMins / 60);
        const checkM = checkTotalMins % 60;
        const checkStr = `${String(checkH).padStart(2, "0")}:${String(checkM).padStart(2, "0")}`;
        
        if (blockedSlotsMap[date]?.has(checkStr)) {
          isOverlap = true;
          break; // ชนกับคิวอื่นในช่วย 120 นาทีนี้
        }
      }
      
      if (isOverlap) continue;

      timeSlots.push(`${String(h).padStart(2, "0")}:${m_str}`);
    }
  }

  // ข้ามหน้าโปรโมชั่นได้เลยแม้ไม่เลือกอะไร
  const canNext = step === 0 ? true : step === 1 ? date && time : step === 2 ? name && phone : true;

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: name, phone,
          services: [], // ไม่มีให้เลือกล่วงหน้าแล้ว
          date, startTime: time, notes,
          promotionId: promotionId,
          lineUserId,
          lineDisplayName,
          linePictureUrl,
        }),
      });
      const data = await res.json();
      if (data.success && data.bookingCode) {
        router.push(`/book/${data.bookingCode}`);
      } else {
        toast.error(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่");
      }
    } catch {
      toast.error("เกิดข้อผิดพลาด กรุณาลองใหม่");
    }
    finally { setSubmitting(false); }
  }

  // Calendar helpers
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const todayDate = new Date();

  if (loading) return <div className="min-h-screen bg-[#FFF8FA] flex items-center justify-center"><Loader2 className="animate-spin text-[#E86A82]" size={28} /></div>;

  return (
    <div className="min-h-screen bg-[#FFF8FA] text-[#2C1E23] font-sans selection:bg-[#FCE4EC]">
      <Toaster position="top-center" toastOptions={{ className: "text-sm font-medium" }} />
      
      {/* Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-[#FAD4DF] sticky top-0 z-50">
        <div className="max-w-md mx-auto px-5 py-4 flex items-center gap-3">
          <Link href="/" className="w-9 h-9 rounded-full bg-white border border-[#FAD4DF] flex items-center justify-center text-[#D4496B] hover:bg-[#FFF0F4] transition-colors shadow-2xs">
            <ChevronLeft size={18} />
          </Link>
          <div className="flex-1">
            <p className="text-sm font-semibold text-[#2C1E23]">{settings.shop_name || "Antoinette Nail"}</p>
            <p className="text-[11px] text-[#825B66]">จองคิวทำเล็บออนไลน์</p>
          </div>
        </div>
      </header>

      <main className="max-w-md mx-auto px-5 py-6 pb-32">
        {/* LINE Login Pre-Booking Gate / Badge */}
        {process.env.NEXT_PUBLIC_LINE_LIFF_ID && !lineUserId && !skipLineLogin ? (
          <div className="bg-white rounded-2xl border border-[#FAD4DF] p-6 shadow-2xs text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#06C755]/10 text-[#06C755] flex items-center justify-center mx-auto">
              <svg viewBox="0 0 24 24" className="w-7 h-7 fill-current">
                <path d="M22.28 11.23c0-4.88-4.9-8.86-10.9-8.86C5.37 2.37.47 6.35.47 11.23c0 4.38 3.93 8.09 9.17 8.76.36.08.85.24.97.55.11.28.07.7.03 1.09l-.15 1c-.04.28-.21 1.09.96.6 1.17-.49 6.29-3.7 8.65-6.39 1.4-1.63 2.18-3.47 2.18-5.61z" />
              </svg>
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-semibold text-[#2C1E23]">เข้าสู่ระบบ LINE ก่อนจองคิว</h1>
              <p className="text-xs text-[#825B66] leading-relaxed">
                เชื่อมต่อครั้งเดียว สะดวกและคุ้มค่ากว่าเดิม:
              </p>
            </div>
            <div className="bg-[#FFF8FA] border border-[#FAD4DF] rounded-xl p-3.5 text-left space-y-2 text-xs text-[#684550]">
              <div className="flex items-start gap-2">
                <Sparkles size={14} className="text-[#E86A82] shrink-0 mt-0.5" />
                <span><strong className="text-[#2C1E23]">สะสมแต้มสมาชิกอัตโนมัติ</strong> ทุกครั้งที่ใช้บริการ ไว้แลกส่วนลดและของรางวัล</span>
              </div>
              <div className="flex items-start gap-2">
                <Check size={14} className="text-[#059640] shrink-0 mt-0.5" />
                <span>รับแจ้งเตือนก่อนถึงคิวทาง LINE อัตโนมัติ ไม่พลาดนัด</span>
              </div>
              <div className="flex items-start gap-2">
                <Check size={14} className="text-[#059640] shrink-0 mt-0.5" />
                <span>ไม่ต้องพิมพ์ส่งรหัสจองในแชท ส่งสลิปหรือเรฟลายเล็บได้เลย</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLineLogin}
              disabled={lineLoading}
              className="w-full py-3.5 px-4 rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-all disabled:opacity-50"
            >
              {lineLoading ? (
                <><Loader2 size={16} className="animate-spin" /> กำลังเชื่อมต่อ LINE...</>
              ) : (
                <>เข้าสู่ระบบด้วย LINE เพื่อจองคิว</>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSkipLineLogin(true)}
              className="text-[11px] text-[#825B66] hover:text-[#D4496B] underline transition-colors"
            >
              จองโดยไม่ใช้ LINE (กรอกข้อมูลเอง)
            </button>
          </div>
        ) : (
          <>
            {lineUserId && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#06C755]/8 border border-[#06C755]/25 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-[#059640] font-medium">
                  <Check size={14} />
                  <span>เชื่อมต่อ LINE แล้ว: คุณ{lineDisplayName || "ลูกค้า"}</span>
                </div>
                <span className="text-[10px] text-[#059640]/80">สะสมแต้ม & แจ้งเตือนอัตโนมัติ</span>
              </div>
            )}

            {/* Progress */}
        <div className="flex items-center gap-1.5 mb-5">
          {STEPS.map((s, i) => (
            <div key={i} className="flex items-center gap-1.5 flex-1">
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 transition-all ${
                i <= step 
                  ? "bg-[#E86A82] text-white shadow-2xs" 
                  : "bg-[#FFF0F4] text-[#825B66] border border-[#FAD4DF]"
              }`}>
                {i < step ? <Check size={12} /> : i + 1}
              </div>
              {i < STEPS.length - 1 && (
                <div className={`flex-1 h-0.5 rounded ${i < step ? "bg-[#E86A82]" : "bg-[#FAD4DF]"}`} />
              )}
            </div>
          ))}
        </div>
        <p className="text-xs text-[#825B66] text-center mb-6 font-medium">ขั้นตอนที่ {step + 1}: {STEPS[step]}</p>

        {/* Step 0: Select Promotion */}
        {step === 0 && (
          <div className="space-y-5">
            
            {/* Banner แจ้งมัดจำ */}
            <div className="p-4 bg-[#FFF0F4] rounded-2xl border border-[#FCD6DF] flex items-start gap-3">
              <div className="mt-0.5"><AlertCircle size={17} className="text-[#E86A82]" /></div>
              <div>
                <p className="text-xs font-semibold text-[#2C1E23]">แจ้งเรื่องการจองคิว</p>
                <p className="text-xs text-[#684550] mt-1 leading-relaxed">
                  การจองคิวออนไลน์มีค่ามัดจำ <span className="font-semibold text-[#D4496B]">{depositAmount.toLocaleString("th-TH")} บาท</span> เพื่อเป็นการล็อกคิวนะคะ (ยอดนี้จะนำไปหักลดค่าทำเล็บจริงหน้าร้านเต็มจำนวนค่ะ) <br/><br/>
                  {settings.booking_policy && <>{settings.booking_policy}<br/><br/></>}
                  {settings.cancellation_policy && <>{settings.cancellation_policy}<br/><br/></>}
                  หลังจากเลือกวันเวลาและยืนยันแล้ว สามารถส่งรูปลายเล็บที่ต้องการทำมาให้ช่างทางไลน์ เพื่อประเมินราคาและเตรียมอุปกรณ์ได้เลยค่ะ
                </p>
              </div>
            </div>

            {/* Promotion Selector */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#825B66]">เลือกโปรโมชั่น (หรือข้ามขั้นตอนนี้ได้เลย)</h3>
              <div className="grid grid-cols-1 gap-2.5">
                {promotions.map(p => (
                  <button
                    key={p.id}
                    onClick={() => selectPromotion(p)}
                    className={`p-4 rounded-xl border transition-all text-left flex items-center justify-between ${
                      promotionId === p.id 
                        ? "border-[#E86A82] bg-[#FFF0F4] shadow-2xs ring-1 ring-[#E86A82]" 
                        : "border-[#FAD4DF] bg-white hover:border-[#E86A82]/50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        promotionId === p.id ? "bg-[#E86A82] text-white" : "bg-[#FFF0F4] text-[#D4496B]"
                      }`}>
                        <Sparkles size={13} />
                      </div>
                      <div>
                        <p className="font-semibold text-xs text-[#2C1E23]">{p.title}</p>
                        <p className="text-[11px] text-[#825B66] mt-0.5">{p.description || "สิทธิพิเศษประจำเดือน"}</p>
                        {p.valid_to && <p className="text-[10px] text-[#D4496B] mt-0.5">ถึง {new Date(p.valid_to).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}</p>}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#D4496B] shrink-0 ml-2">
                      {p.promotion_type === "discount" ? "ลด " : "ราคา "}฿{p.price.toLocaleString("th-TH")}
                    </span>
                  </button>
                ))}
                {promotions.length === 0 && (
                  <div className="text-center py-6 bg-white rounded-xl border border-[#FAD4DF]">
                    <p className="text-xs text-[#825B66]">ไม่มีโปรโมชั่นพิเศษในขณะนี้ สามารถกด "ถัดไป" เพื่อเลือกวันเวลาได้เลยค่ะ</p>
                  </div>
                )}
              </div>
            </div>

          </div>
        )}

        {/* Step 1: Date & Time */}
        {step === 1 && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3.5">
                <button onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); } else setCalMonth(m => m - 1); }} className="w-8 h-8 rounded-lg bg-[#FFF0F4] text-[#D4496B] flex items-center justify-center hover:bg-[#FCE4EC] transition-colors"><ChevronLeft size={16} /></button>
                <h3 className="font-semibold text-[#2C1E23] text-xs">{THAI_MONTHS[calMonth]} {calYear + 543}</h3>
                <button onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); } else setCalMonth(m => m + 1); }} className="w-8 h-8 rounded-lg bg-[#FFF0F4] text-[#D4496B] flex items-center justify-center hover:bg-[#FCE4EC] transition-colors"><ChevronRight size={16} /></button>
              </div>
              <div className="grid grid-cols-7 mb-1">{THAI_DAYS.map((d, i) => <div key={d} className={`text-center text-[11px] font-medium py-1 ${i === 0 ? "text-[#D4496B] font-semibold" : "text-[#825B66]"}`}>{d}</div>)}</div>
              <div className="grid grid-cols-7 gap-1">
                {[...Array(firstDay)].map((_, i) => <div key={`e${i}`} />)}
                {[...Array(daysInMonth)].map((_, i) => {
                  const day = i + 1;
                  const thisDate = new Date(calYear, calMonth, day);
                  const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const isPast = thisDate < new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
                  const isClosed = isClosedDay(thisDate, settings);
                  const isSel = date === dateStr;
                  const bookCount = dayBookingCounts[day] || 0;
                  const maxPerDayForThisDate = getCapacityForDay(thisDate);
                  const isFull = bookCount >= maxPerDayForThisDate;
                  const isDisabled = isPast || isFull || isClosed;
                  return (
                    <button key={day} disabled={isDisabled} onClick={() => setDate(dateStr)}
                      className={`py-2 rounded-xl text-xs font-medium transition-all ${
                        isSel ? "bg-[#E86A82] text-white shadow-2xs font-semibold"
                          : isPast ? "text-stone-300 cursor-default"
                            : isClosed ? "text-stone-300 bg-stone-50 line-through cursor-not-allowed"
                              : isFull ? "text-stone-300 bg-stone-50 cursor-not-allowed"
                                : "hover:bg-[#FFF0F4] text-[#2C1E23]"
                      }`}>
                      {day}
                      {isClosed && !isPast && <p className="text-[8px] text-stone-300">ปิด</p>}
                      {isFull && !isClosed && !isPast && <p className="text-[8px] text-stone-300">เต็ม</p>}
                      {!isDisabled && bookCount > 0 && <div className={`w-1 h-1 rounded-full mx-auto mt-0.5 ${isSel ? "bg-white" : "bg-emerald-400"}`} />}
                    </button>
                  );
                })}
              </div>
            </div>
            {date && (
              <div className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs">
                <h4 className="text-xs font-semibold text-[#2C1E23] mb-3 flex items-center gap-1.5"><Clock size={13} className="text-[#E86A82]" /> เลือกเวลาเริ่มทำเล็บ</h4>
                <div className="grid grid-cols-4 gap-2">
                  {timeSlots.map(t => {
                    const isSelected = time === t;
                    return (
                      <button key={t} onClick={() => setTime(t)}
                        className={`py-2 rounded-xl text-xs font-medium border transition-all ${
                          isSelected 
                            ? "bg-[#E86A82] text-white border-transparent shadow-2xs font-semibold"
                            : "bg-white text-[#2C1E23] border-[#FAD4DF] hover:border-[#E86A82]"
                        }`}>
                        {t}
                      </button>
                    );
                  })}
                  {timeSlots.length === 0 && (
                    <p className="col-span-4 text-center text-xs text-[#D4496B] py-3 bg-[#FFF0F4] rounded-xl border border-[#FCD6DF]">
                      ขออภัยค่ะ ไม่มีช่วงเวลาว่างสำหรับวันนี้แล้ว กรุณาเลือกวันอื่นนะคะ
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Contact Info */}
        {step === 2 && (
          <div className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#2C1E23] mb-1.5">ชื่อ-นามสกุล หรือชื่อเล่น *</label>
              <div className="relative">
                <User size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#825B66]" />
                <input 
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                  placeholder="เช่น คุณพลอย" 
                  required 
                  className="w-full px-3.5 py-3 pl-9 rounded-xl border border-[#FAD4DF] bg-[#FFF8FA] text-xs focus:ring-1 focus:ring-[#E86A82] focus:border-[#E86A82] outline-none text-[#2C1E23] placeholder:text-[#B89DA4]" 
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2C1E23] mb-1.5">เบอร์โทรศัพท์ (สำหรับสะสมแต้ม) *</label>
              <div className="relative">
                <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#825B66]" />
                <input 
                  value={phone} 
                  onChange={e => setPhone(e.target.value)} 
                  placeholder="08X-XXX-XXXX" 
                  required 
                  className="w-full px-3.5 py-3 pl-9 rounded-xl border border-[#FAD4DF] bg-[#FFF8FA] text-xs focus:ring-1 focus:ring-[#E86A82] focus:border-[#E86A82] outline-none text-[#2C1E23] placeholder:text-[#B89DA4]" 
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2C1E23] mb-1.5">รายละเอียดเพิ่มเติม / ลายที่สนใจ (ถ้ามี)</label>
              <div className="relative">
                <FileText size={14} className="absolute left-3.5 top-3 text-[#825B66]" />
                <textarea 
                  value={notes} 
                  onChange={e => setNotes(e.target.value)} 
                  rows={3} 
                  placeholder="เช่น ทาสีเจลมือ + เพ้นท์ลายลูกแก้ว, ล้างสีเดิม..." 
                  className="w-full px-3.5 py-3 pl-9 rounded-xl border border-[#FAD4DF] bg-[#FFF8FA] text-xs focus:ring-1 focus:ring-[#E86A82] focus:border-[#E86A82] outline-none text-[#2C1E23] placeholder:text-[#B89DA4] resize-none" 
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Summary */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs space-y-3">
              <h4 className="font-semibold text-[#2C1E23] text-xs">สรุปการจอง</h4>
              {activePromotion ? (
                <div className="flex items-center gap-2 text-xs">
                  <Sparkles size={12} className="text-[#E86A82] shrink-0" />
                  <span className="text-[#2C1E23]">โปรโมชั่น: {activePromotion.title}</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#2C1E23]">จองคิวทำเล็บ (เลือกบริการและประเมินราคาที่หน้าร้าน)</span>
                </div>
              )}
              
              <div className="h-px bg-[#FAD4DF]" />
              <div className="flex justify-between items-center">
                <span className="text-xs text-[#684550]">มัดจำล็อกคิว
                  <span className="text-[10px] text-[#825B66] ml-1">(ชำระในขั้นตอนถัดไป)</span>
                </span>
                <span className="text-base font-bold text-[#D4496B]">฿{depositAmount.toLocaleString("th-TH")}</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-[#2C1E23]"><CalendarDays size={13} className="text-[#E86A82]" /><span>{date ? new Date(date).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}</span></div>
              <div className="flex items-center gap-2 text-[#2C1E23]"><Clock size={13} className="text-[#E86A82]" /><span>เวลา {time} น.</span></div>
              <div className="flex items-center gap-2 text-[#2C1E23]"><User size={13} className="text-[#E86A82]" /><span>คุณ {name}</span></div>
              <div className="flex items-center gap-2 text-[#2C1E23]"><Phone size={13} className="text-[#E86A82]" /><span>{phone}</span></div>
              {notes && <div className="flex items-center gap-2 text-[#684550]"><FileText size={13} className="text-[#E86A82]" /><span>{notes}</span></div>}
            </div>

            <div className="bg-[#FFF0F4] rounded-xl p-3 border border-[#FCD6DF]">
              <p className="text-xs text-center text-[#684550] leading-relaxed">
                หลังกดยืนยัน ระบบจะแสดง QR Code ชำระมัดจำ พร้อมช่องทางส่งสลิปผ่านเว็บหรือผ่าน LINE ได้ทันทีค่ะ
              </p>
            </div>
          </div>
        )}
          </>
        )}
      </main>

      {/* Bottom Bar */}
      {!(process.env.NEXT_PUBLIC_LINE_LIFF_ID && !lineUserId && !skipLineLogin) && (
      <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-[#FAD4DF] p-4 z-20">
        <div className="max-w-md mx-auto flex items-center gap-3">
          {step > 0 && (
            <button onClick={() => setStep(s => s - 1)} className="px-4 py-3 rounded-xl border border-[#FAD4DF] text-[#684550] text-xs font-medium hover:bg-[#FFF0F4] transition-all">
              <ChevronLeft size={14} className="inline mr-1" /> ย้อนกลับ
            </button>
          )}
          <div className="flex-1 text-right">
            {step === 3 && <p className="text-xs text-[#825B66]">มัดจำ <span className="font-bold text-[#D4496B]">฿{depositAmount.toLocaleString("th-TH")}</span></p>}
          </div>
          {step < 3 ? (
            <button onClick={() => setStep(s => s + 1)} disabled={!canNext}
              className="px-6 py-3 bg-[#E86A82] text-white font-medium text-xs tracking-wide rounded-xl shadow-xs disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 transition-all hover:bg-[#D95770] active:scale-[0.99]">
              ถัดไป <ArrowRight size={14} />
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={submitting}
              className="px-6 py-3 bg-[#E86A82] text-white font-medium text-xs tracking-wide rounded-xl shadow-xs disabled:opacity-50 flex items-center gap-2 transition-all hover:bg-[#D95770] active:scale-[0.99]">
              {submitting ? <><Loader2 size={14} className="animate-spin" /> กำลังจอง...</> : <>ยืนยันจองคิว</>}
            </button>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

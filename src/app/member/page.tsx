"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase-browser";
import { Search, Trophy, Phone, User, Calendar, Star, Sparkles, ChevronLeft, CreditCard, Gift, Loader2, Clock, Plus, Award } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { Reward, CustomerCoupon, Customer, ShopSettings, settingsToMap, DEFAULT_SETTINGS, PUBLIC_SHOP_SETTING_KEYS, Review } from "@/lib/types";
import liff from "@line/liff";

function MemberContent() {
  const searchParams = useSearchParams();
  const linkLineId = searchParams?.get("link_line");
  const linkName = searchParams?.get("name");
  
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [settings, setSettings] = useState<Record<string, string>>(DEFAULT_SETTINGS);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [myCoupons, setMyCoupons] = useState<CustomerCoupon[]>([]);
  const [pointsHistory, setPointsHistory] = useState<any[]>([]);
  const [redeeming, setRedeeming] = useState(false);
  const liffInitialized = useRef(false);

  // Registration & Update state
  const [isRegistering, setIsRegistering] = useState(false);
  const [isUpdatingInfo, setIsUpdatingInfo] = useState(false);
  const [regName, setRegName] = useState(linkName || "");
  const [regPhone, setRegPhone] = useState("");
  const [regBirthdate, setRegBirthdate] = useState("");

  // Review state
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [hasReviewed, setHasReviewed] = useState(false);

  useEffect(() => {
    // เช็ค Cookie ว่ามี session ไหม
    const cookies = document.cookie.split(";").reduce((acc, cookie) => {
      const [key, value] = cookie.trim().split("=");
      acc[key] = decodeURIComponent(value);
      return acc;
    }, {} as Record<string, string>);

    if (cookies.customer_phone && !hasSearched) {
      setPhone(cookies.customer_phone);
      // Auto login by phone if cookie exists
      handleSearchByPhone(cookies.customer_phone);
    }

    (async () => {
      const { data: setData } = await supabase.from("shop_settings").select("*").in("key", [...PUBLIC_SHOP_SETTING_KEYS]);
      if (setData && setData.length > 0) setSettings({ ...DEFAULT_SETTINGS, ...settingsToMap(setData as ShopSettings[]) });

      const rewardsRes = await supabase.from("rewards").select("*").eq("is_active", true).order("points_required", { ascending: true });
      if (rewardsRes.data) {
        setRewards(rewardsRes.data as Reward[]);
      }
    })();

    // Init LIFF เพียงครั้งเดียว
    const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID;
    if (liffId && !liffInitialized.current) {
      liffInitialized.current = true;
      liff.init({ liffId })
        .then(() => {
          // ถ้า user login ผ่าน LINE มาแล้ว ให้ auto-login เลย
          if (liff.isLoggedIn()) {
            handleLiffLogin();
          }
        })
        .catch((err) => {
          console.error("LIFF init failed:", err);
          liffInitialized.current = false; // reset เพื่อให้ลองใหม่ได้
        });
    }
  }, []);

  async function handleLiffLogin() {
    try {
      setLoading(true);
      const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID;
      if (!liffId) {
        toast.error("ยังไม่ได้ตั้งค่า LIFF ID");
        setLoading(false);
        return;
      }

      // Init LIFF ถ้ายังไม่ได้ init (กรณีกดปุ่มโดยตรง)
      if (!liffInitialized.current) {
        liffInitialized.current = true;
        await liff.init({ liffId });
      }

      // ถ้ายังไม่ได้ login ให้ redirect ไปหน้า LINE Login
      if (!liff.isLoggedIn()) {
        sessionStorage.setItem("liff_return_to", window.location.pathname + window.location.search);
        liff.login();
        return; // จะ redirect ออกไป แล้วกลับมาใหม่
      }

      // ดึงโปรไฟล์
      let profile: any;
      try {
        profile = await liff.getProfile();
      } catch (e) {
        // fallback: ใช้ decoded ID token
        profile = liff.getDecodedIDToken();
        if (!profile) throw new Error("ไม่สามารถดึงข้อมูลโปรไฟล์ได้");
      }

      const lineUserId = profile.userId || profile.sub;
      const displayName = profile.displayName || profile.name || "Member";

      // ค้นหาลูกค้าจาก LINE ID
      const { data: existingCust } = await supabase
        .from("customers")
        .select("*")
        .eq("line_id", lineUserId)
        .limit(1)
        .single();

      if (existingCust) {
        // มีประวัติแล้ว เข้าสู่ระบบได้เลย
        setCustomer(existingCust);
        const { data: latestSettings } = await supabase.from("shop_settings").select("*").in("key", [...PUBLIC_SHOP_SETTING_KEYS]);
        const settingsMap = latestSettings ? { ...DEFAULT_SETTINGS, ...settingsToMap(latestSettings) } : settings;
        fetchCustomerData(existingCust.id, existingCust.points, settingsMap);

        if (!existingCust.name || !existingCust.birthdate) {
          setRegName(existingCust.name || displayName);
          setRegBirthdate(existingCust.birthdate || "");
          setIsUpdatingInfo(true);
        }
      } else {
        // ยังไม่เคยเป็นสมาชิก -> พาไปหน้าสมัคร
        setCustomer(null);
        setRegName(displayName);
        window.history.replaceState({}, "", `/member?link_line=${lineUserId}&name=${encodeURIComponent(displayName)}`);
        setIsRegistering(true);
      }
    } catch (err: any) {
      console.error("LIFF Login Error:", err);
      toast.error("เข้าสู่ระบบผ่าน LINE ไม่สำเร็จ กรุณาลองใหม่");
      liffInitialized.current = false; // reset เพื่อให้ลอง init ใหม่ได้
    } finally {
      setLoading(false);
    }
  }

  async function fetchCustomerData(customerId: string, currentPoints: number, currentSettings: Record<string, string>) {
    fetchMyCoupons(customerId);
    fetchPointsHistory(customerId, currentPoints, currentSettings);
  }

  async function fetchMyCoupons(customerId: string) {
    const { data } = await supabase
      .from("customer_coupons")
      .select("*, rewards(*)")
      .eq("customer_id", customerId)
      .eq("status", "active");
    if (data) setMyCoupons(data as CustomerCoupon[]);
  }

  async function fetchPointsHistory(customerId: string, currentPoints: number, currentSettings: Record<string, string>) {
    const { data: bookings } = await supabase
      .from("bookings")
      .select("id, start_time, total_price, discount_amount, status")
      .eq("customer_id", customerId)
      .eq("status", "completed")
      .order("start_time", { ascending: false });

    const { data: coupons } = await supabase
      .from("customer_coupons")
      .select("id, created_at, rewards(title, points_required)")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false });

    const history: any[] = [];
    if (bookings) {
      bookings.forEach(b => {
        const rate = Number(currentSettings.points_rate_amount || 500);
        const pointsPerBooking = Number(currentSettings.points_per_booking || 1);
        
        // ราคาหลังหักส่วนลด (สำหรับคำนวณแต้ม)
        const finalPrice = (b.total_price || 0) - (b.discount_amount || 0);
        const baseEarned = rate > 0 ? Math.floor(finalPrice / rate) : pointsPerBooking;
        
        // คำนวณ Multiplier
        let multiplier = 1;
        try {
          const tiers = JSON.parse(currentSettings.membership_tiers || "[]");
          const sortedTiers = [...tiers].sort((a: any, b: any) => b.min_points - a.min_points);
          const currentTier = sortedTiers.find((t: any) => currentPoints >= (t.min_points || 0));
          if (currentTier) multiplier = currentTier.multiplier || 1;
        } catch (e) { console.error("Tier calc error in history:", e); }

        const earned = Math.max(1, Math.floor(baseEarned * multiplier));
        history.push({ id: `bkg-${b.id}`, date: b.start_time, title: "ทำเล็บ", points: earned, type: "earn" });
      });
    }
    if (coupons) {
      coupons.forEach(c => {
        const couponReward = Array.isArray(c.rewards) ? c.rewards[0] : c.rewards;
        history.push({ id: `cpn-${c.id}`, date: c.created_at, title: `แลกคูปอง: ${couponReward?.title || "รางวัล"}`, points: -(couponReward?.points_required || 0), type: "redeem" });
      });
    }
    setPointsHistory(history.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
  }

  async function handleSearchByPhone(phoneNumber: string) {
    if (!phoneNumber) return;
    setLoading(true);
    setHasSearched(false);
    
    try {
      const cleanPhone = phoneNumber.replace(/\D/g, "");
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .ilike("phone", `%${cleanPhone}%`)
        .limit(1)
        .single();

      if (error && error.code === "PGRST116") {
        // ไม่พบข้อมูล -> ให้สมัครสมาชิก
        setCustomer(null);
        setRegPhone(cleanPhone);
        if (linkName) setRegName(linkName);
        setIsRegistering(true);
      } else if (data) {
        // หากกำลังผูก LINE ID ให้ทำการอัปเดต
        if (linkLineId) {
          await supabase.from("customers").update({ line_id: linkLineId }).eq("id", data.id);
          toast.success("ผูกบัญชี LINE สำเร็จ!");
          // ลบ query param
          window.history.replaceState({}, "", "/member");
        }
        
        // Save to cookie for auto login
        document.cookie = `customer_phone=${phoneNumber}; path=/; max-age=${60 * 60 * 24 * 30}`;
        
        setCustomer(data);
        
        // ดึงข้อมูลการตั้งค่าล่าสุดด้วยเพื่อให้คำนวณประวัติแต้มถูก
        const { data: latestSettings } = await supabase.from("shop_settings").select("*").in("key", [...PUBLIC_SHOP_SETTING_KEYS]);
        const settingsMap = latestSettings ? { ...DEFAULT_SETTINGS, ...settingsToMap(latestSettings) } : settings;

        fetchCustomerData(data.id, data.points, settingsMap);
        
        // เช็คว่าข้อมูลครบไหม
        if (!data.name || !data.birthdate) {
          setRegName(data.name || linkName || "");
          setRegPhone(data.phone || phoneNumber);
          setRegBirthdate(data.birthdate || "");
          setIsUpdatingInfo(true);
        }
      }
    } catch (err) {
      toast.error("เกิดข้อผิดพลาดในการค้นหา");
    } finally {
      setLoading(false);
      setHasSearched(true);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    await handleSearchByPhone(phone);
  }

  async function handleRegisterOrUpdate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const toastId = toast.loading(isUpdatingInfo ? "กำลังอัปเดตข้อมูล..." : "กำลังสมัครสมาชิก...");

    try {
      const cleanPhone = regPhone.replace(/\D/g, "");
      
      if (isUpdatingInfo && customer) {
        // อัปเดตข้อมูล
        const { error } = await supabase
          .from("customers")
          .update({ name: regName, birthdate: regBirthdate || null, line_id: linkLineId || customer.line_id })
          .eq("id", customer.id);
        
        if (error) throw error;
        setCustomer({ ...customer, name: regName, birthdate: regBirthdate || null, line_id: linkLineId || customer.line_id });
        setIsUpdatingInfo(false);
        toast.success("อัปเดตข้อมูลสำเร็จ!", { id: toastId });
        
        if (linkLineId) window.history.replaceState({}, "", "/member");

      } else {
        // สมัครใหม่ -> เช็คก่อนว่าเบอร์นี้มีในระบบหรือยัง (กรณีแอดมินเคยจองให้)
        const { data: existing } = await supabase
          .from("customers")
          .select("*")
          .eq("phone", cleanPhone)
          .maybeSingle();

        if (existing) {
          // ถ้ามีเบอร์นี้แล้ว ให้ "ผูกบัญชี" แทนการสร้างใหม่
          const { data: updatedCust, error: linkErr } = await supabase
            .from("customers")
            .update({ 
              line_id: linkLineId || existing.line_id,
              name: regName || existing.name,
              birthdate: regBirthdate || existing.birthdate
            })
            .eq("id", existing.id)
            .select()
            .single();

          if (linkErr) throw linkErr;
          
          document.cookie = `customer_phone=${cleanPhone}; path=/; max-age=${60 * 60 * 24 * 30}`;
          setCustomer(updatedCust);
          setIsRegistering(false);
          toast.success("ผูกบัญชีสมาชิกเดิมของคุณเรียบร้อยค่ะ! ✨", { id: toastId });
        } else {
          // ถ้าไม่มีจริงๆ ถึงจะสร้างใหม่
          const { data: newCust, error } = await supabase
            .from("customers")
            .insert([{
              name: regName,
              phone: cleanPhone,
              line_id: linkLineId || null,
              birthdate: regBirthdate || null,
              points: 0
            }])
            .select()
            .single();
            
          if (error) throw error;
          
          document.cookie = `customer_phone=${cleanPhone}; path=/; max-age=${60 * 60 * 24 * 30}`;
          setCustomer(newCust);
          setIsRegistering(false);
          toast.success("สมัครสมาชิกสำเร็จ!", { id: toastId });
        }
        
        if (linkLineId) window.history.replaceState({}, "", "/member");
      }
    } catch (err: any) {
      toast.error(err.message || "เกิดข้อผิดพลาด", { id: toastId });
    } finally {
      setLoading(false);
    }
  }

  async function handleRedeem(reward: Reward) {
    if (!customer) return;
    if (customer.points < reward.points_required) {
      toast.error("แต้มไม่พอแลกคูปองนี้ค่ะ");
      return;
    }
    if (!confirm(`ยืนยันการใช้ ${reward.points_required} แต้ม เพื่อแลก "${reward.title}" หรือไม่?`)) return;

    setRedeeming(true);
    const toastId = toast.loading("กำลังแลกคูปอง...");

    try {
      // 1. Deduct points
      const newPoints = customer.points - reward.points_required;
      const { error: updateError } = await supabase
        .from("customers")
        .update({ points: newPoints })
        .eq("id", customer.id);
      
      if (updateError) throw updateError;

      // 2. Insert coupon
      const { error: insertError } = await supabase
        .from("customer_coupons")
        .insert([{
          customer_id: customer.id,
          reward_id: reward.id,
          status: "active"
        }]);

      if (insertError) throw insertError;

      // 3. Update UI
      setCustomer({ ...customer, points: newPoints });
      await fetchCustomerData(customer.id, newPoints, settings);
      toast.success("แลกคูปองสำเร็จ! ดูได้ที่ 'คูปองของฉัน'", { id: toastId });
    } catch (err) {
      toast.error("เกิดข้อผิดพลาดในการแลกคูปอง", { id: toastId });
    } finally {
      setRedeeming(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!customer) return;
    setSubmittingReview(true);
    const toastId = toast.loading("กำลังบันทึกรีวิว...");
    
    try {
      const { error } = await supabase.from("reviews").insert([{
        customer_id: customer.id,
        rating,
        comment,
        is_published: true
      }]);
      
      if (error) throw error;
      
      setHasReviewed(true);
      toast.success("ขอบคุณสำหรับรีวิวค่ะ!", { id: toastId });
    } catch (err) {
      toast.error("เกิดข้อผิดพลาดในการส่งรีวิว", { id: toastId });
    } finally {
      setSubmittingReview(false);
    }
  }

  // คำนวณระดับสมาชิก
  const points = customer?.points || 0;
  let tier = "Classic";
  let tierBg = "bg-gradient-to-br from-[#FFF5F8] via-[#FFEBF1] to-[#FAD4DF]";
  let tierBorder = "border border-[#FCD6DF]";
  let tierText = "text-[#2C1E23]";
  let tierSubtext = "text-[#825B66]";
  let tierBadge = "bg-white/85 text-[#D4496B] border border-[#FCD6DF]";
  let tierIcon = "text-[#E86A82]";

  try {
    const tiers = JSON.parse(settings.membership_tiers || "[]");
    const sortedTiers = [...tiers].sort((a: any, b: any) => b.min_points - a.min_points);
    const currentTier = sortedTiers.find((t: any) => points >= (t.min_points || 0));

    if (currentTier) {
      tier = currentTier.name;
      if (tier.toLowerCase().includes("gold")) {
        tierBg = "bg-gradient-to-br from-[#FFFDF5] via-[#FEF3C7] to-[#FDE68A]";
        tierBorder = "border border-[#FCD34D]";
        tierText = "text-[#78350F]";
        tierSubtext = "text-[#92400E]";
        tierBadge = "bg-white/85 text-[#B45309] border border-[#FCD34D]";
        tierIcon = "text-[#D97706]";
      } else if (tier.toLowerCase().includes("silver")) {
        tierBg = "bg-gradient-to-br from-[#F8FAFC] via-[#F1F5F9] to-[#E2E8F0]";
        tierBorder = "border border-[#CBD5E1]";
        tierText = "text-[#1E293B]";
        tierSubtext = "text-[#64748B]";
        tierBadge = "bg-white/85 text-[#475569] border border-[#CBD5E1]";
        tierIcon = "text-[#94A3B8]";
      } else if (tier.toLowerCase().includes("platinum") || tier.toLowerCase().includes("diamond")) {
        tierBg = "bg-gradient-to-br from-[#FAF5FF] via-[#F3E8FF] to-[#E9D5FF]";
        tierBorder = "border border-[#D8B4FE]";
        tierText = "text-[#581C87]";
        tierSubtext = "text-[#7E22CE]";
        tierBadge = "bg-white/85 text-[#6B21A8] border border-[#D8B4FE]";
        tierIcon = "text-[#A855F7]";
      }
    }
  } catch (e) { console.error("Tier calc error:", e); }



  return (
    <div className="min-h-screen bg-[#FFF8FA] text-[#2C1E23] font-sans selection:bg-[#FCE4EC] pb-24">
      <Toaster position="top-center" toastOptions={{ className: "text-sm font-medium" }} />
      
      {/* Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-[#FAD4DF] sticky top-0 z-50">
        <div className="max-w-md mx-auto px-5 py-4 flex items-center gap-3">
          <Link href="/" className="w-9 h-9 rounded-full bg-white border border-[#FAD4DF] flex items-center justify-center text-[#D4496B] hover:bg-[#FFF0F4] transition-colors shadow-2xs">
            <ChevronLeft size={18} />
          </Link>
          <div className="flex-1">
            <p className="text-sm font-semibold text-[#2C1E23]">บัตรสะสมแต้ม</p>
            <p className="text-[11px] text-[#825B66]">เช็คแต้มสะสม & สิทธิพิเศษ</p>
          </div>
          <div className="w-8 h-8 rounded-xl bg-[#FFF0F4] border border-[#FCD6DF] flex items-center justify-center text-[#D4496B]">
            <Award size={16} />
          </div>
        </div>
      </header>

      <main className="max-w-md mx-auto px-5 py-6">
        
        {isRegistering || isUpdatingInfo ? (
          <div className="space-y-5 animate-slide-up">
            <div className="text-center space-y-1 mb-6">
              <h1 className="text-xl font-semibold text-[#2C1E23] tracking-tight">
                {isUpdatingInfo ? "อัปเดตข้อมูลส่วนตัว" : "สมัครสมาชิกใหม่"}
              </h1>
              <p className="text-xs text-[#825B66]">กรอกข้อมูลเพื่อรับสิทธิประโยชน์และสะสมแต้ม</p>
            </div>
            <form onSubmit={handleRegisterOrUpdate} className="bg-white rounded-2xl shadow-2xs border border-[#FAD4DF] p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#2C1E23] mb-1.5 ml-0.5">ชื่อ-นามสกุล / ชื่อเล่น</label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#825B66]" />
                  <input type="text" value={regName} onChange={e => setRegName(e.target.value)} required className="w-full pl-9 pr-3.5 py-3 bg-[#FFF8FA] border border-[#FAD4DF] rounded-xl focus:ring-1 focus:ring-[#E86A82] outline-none text-xs font-medium text-[#2C1E23] placeholder:text-[#B89DA4]" placeholder="ชื่อของคุณ" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E23] mb-1.5 ml-0.5">เบอร์โทรศัพท์ (ถ้ามี)</label>
                <div className="relative">
                  <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#825B66]" />
                  <input type="tel" value={regPhone} onChange={e => setRegPhone(e.target.value)} className="w-full pl-9 pr-3.5 py-3 bg-[#FFF8FA] border border-[#FAD4DF] rounded-xl focus:ring-1 focus:ring-[#E86A82] outline-none text-xs font-medium text-[#2C1E23] placeholder:text-[#B89DA4]" placeholder="08X-XXX-XXXX" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E23] mb-1.5 ml-0.5">วัน/เดือน/ปีเกิด (เพื่อรับสิทธิพิเศษวันเกิด)</label>
                <div className="relative">
                  <Calendar size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#825B66]" />
                  <input type="date" value={regBirthdate} onChange={e => setRegBirthdate(e.target.value)} required className="w-full pl-9 pr-3.5 py-3 bg-[#FFF8FA] border border-[#FAD4DF] rounded-xl focus:ring-1 focus:ring-[#E86A82] outline-none text-xs font-medium text-[#2C1E23]" />
                </div>
              </div>
              <button type="submit" disabled={loading} className="w-full bg-[#E86A82] hover:bg-[#D95770] text-white font-medium text-xs tracking-wide py-3.5 px-4 rounded-xl shadow-xs transition-all flex items-center justify-center gap-2">
                {loading ? <><Loader2 size={16} className="animate-spin" /> กำลังบันทึก...</> : "บันทึกข้อมูลสมาชิก"}
              </button>
              {isRegistering && (
                <button type="button" onClick={() => setIsRegistering(false)} className="w-full mt-2 text-xs text-[#825B66] font-medium hover:text-[#D4496B] transition-colors py-1">
                  ยกเลิก / กลับไปเข้าสู่ระบบ
                </button>
              )}
            </form>
          </div>
        ) : !customer ? (
          <div className="space-y-5 animate-fade-in">
            <div className="text-center space-y-1 mb-6">
              <div className="w-14 h-14 bg-[#FFF0F4] border border-[#FCD6DF] rounded-2xl flex items-center justify-center mx-auto mb-3.5 shadow-2xs text-[#D4496B]">
                <Trophy className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-semibold text-[#2C1E23] tracking-tight">
                {linkLineId ? "ผูกบัญชี LINE" : "เข้าสู่ระบบสมาชิก"}
              </h1>
              <p className="text-xs text-[#825B66]">
                {linkLineId ? `คุณ ${linkName || ""} กรุณากรอกเบอร์โทรที่เคยใช้บริการเพื่อผูกบัญชี` : "ล็อกอินด้วย LINE หรือกรอกเบอร์โทรที่ใช้จองคิว"}
              </p>
            </div>

            {!linkLineId && (
              <button onClick={handleLiffLogin} disabled={loading} className="w-full bg-[#06C755] hover:bg-[#05b34c] text-white font-medium text-xs tracking-wide py-3.5 px-4 rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 active:scale-[0.99] mb-4">
                {loading ? <Loader2 size={18} className="animate-spin" /> : (
                  <>
                    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white">
                      <path d="M22.28 11.23c0-4.88-4.9-8.86-10.9-8.86C5.37 2.37.47 6.35.47 11.23c0 4.38 3.93 8.09 9.17 8.76.36.08.85.24.97.55.11.28.07.7.03 1.09l-.15 1c-.04.28-.21 1.09.96.6 1.17-.49 6.29-3.7 8.65-6.39 1.4-1.63 2.18-3.47 2.18-5.61z"/>
                    </svg>
                    เข้าสู่ระบบด้วย LINE (สะสมแต้มอัตโนมัติ)
                  </>
                )}
              </button>
            )}

            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px bg-[#FAD4DF]"></div>
              <span className="text-[11px] font-medium text-[#B89DA4]">หรือกรอกเบอร์โทรศัพท์</span>
              <div className="flex-1 h-px bg-[#FAD4DF]"></div>
            </div>

            <form onSubmit={handleSearch} className="bg-white rounded-2xl shadow-2xs border border-[#FAD4DF] p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#2C1E23] mb-1.5 ml-0.5">
                  เบอร์โทรศัพท์ที่ใช้จองคิว
                </label>
                <div className="relative">
                  <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#825B66]" />
                  <input
                    type="tel"
                    placeholder="08X-XXX-XXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-3 bg-[#FFF8FA] border border-[#FAD4DF] rounded-xl focus:ring-1 focus:ring-[#E86A82] outline-none text-xs font-medium text-[#2C1E23] placeholder:text-[#B89DA4]"
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#E86A82] hover:bg-[#D95770] text-white font-medium text-xs tracking-wide py-3.5 px-4 rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99]"
              >
                {loading ? (
                  <><Loader2 size={16} className="animate-spin" /> กำลังตรวจสอบข้อมูล...</>
                ) : (
                  <><Search size={15} /> ตรวจสอบบัตรสมาชิก</>
                )}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-6 animate-slide-up">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#2C1E23]">บัตรสมาชิกของคุณ</h2>
                <p className="text-xs text-[#825B66]">สถานะและสิทธิประโยชน์สะสมแต้ม</p>
              </div>
              <button onClick={() => {
                setCustomer(null); 
                setPhone(""); 
                document.cookie = "customer_phone=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
                document.cookie = "customer_id=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
              }} className="text-xs font-medium text-[#D4496B] bg-[#FFF0F4] hover:bg-[#FAD4DF] px-3.5 py-1.5 rounded-full border border-[#FCD6DF] transition-colors">
                ออกจากระบบ
              </button>
            </div>

            {/* Member Card */}
            <div className={`relative overflow-hidden rounded-2xl p-6 shadow-2xs ${tierBg} ${tierBorder} transition-transform`}>
              <div className="relative z-10 flex flex-col justify-between min-h-[160px]">
                <div className="flex justify-between items-start">
                  <div>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider ${tierSubtext}`}>Antoinette Nail Membership</span>
                    <h3 className={`text-xl font-bold ${tierText} mt-0.5 tracking-tight`}>{customer.name}</h3>
                  </div>
                  <div className={`px-2.5 py-1 rounded-full text-xs font-semibold ${tierBadge} flex items-center gap-1 shadow-2xs`}>
                    <Sparkles size={12} /> {tier}
                  </div>
                </div>

                <div className="flex items-end justify-between pt-6 border-t border-black/5 mt-4">
                  <div>
                    <p className={`text-[11px] font-medium ${tierSubtext} mb-0.5`}>แต้มสะสมปัจจุบัน</p>
                    <div className="flex items-baseline gap-1">
                      <span className={`text-4xl font-extrabold ${tierText} tracking-tight`}>{points.toLocaleString("th-TH")}</span>
                      <span className={`text-xs font-semibold ${tierSubtext}`}>คะแนน</span>
                    </div>
                  </div>
                  <div className="w-11 h-11 rounded-xl bg-white/60 backdrop-blur-xs border border-white/60 flex items-center justify-center">
                    <CreditCard size={22} className={tierIcon} />
                  </div>
                </div>
              </div>
            </div>

            {/* Points History */}
            {pointsHistory.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-[#2C1E23] text-sm flex items-center gap-2">
                    <Clock size={16} className="text-[#E86A82]" /> ประวัติแต้มสะสม
                  </h4>
                  <span className="text-[11px] text-[#825B66]">ล่าสุด {pointsHistory.length} รายการ</span>
                </div>
                <div className="bg-white rounded-2xl border border-[#FAD4DF] overflow-hidden divide-y divide-[#FFF0F4] shadow-2xs">
                  {pointsHistory.slice(0, 5).map((item) => (
                    <div key={item.id} className="p-3.5 flex items-center justify-between hover:bg-[#FFF8FA] transition-colors">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${item.type === "earn" ? "bg-emerald-50 text-emerald-600 border border-emerald-100" : "bg-[#FFF0F4] text-[#D4496B] border border-[#FCD6DF]"}`}>
                          {item.type === "earn" ? <Plus size={16} /> : <Gift size={16} />}
                        </div>
                        <div>
                          <p className="text-xs font-medium text-[#2C1E23]">{item.title}</p>
                          <p className="text-[10px] text-[#825B66]">{new Date(item.date).toLocaleDateString("th-TH", { day: 'numeric', month: 'short', year: '2-digit' })} · {new Date(item.date).toLocaleTimeString("th-TH", { hour: '2-digit', minute: '2-digit' })} น.</p>
                        </div>
                      </div>
                      <div className={`font-semibold text-xs ${item.type === "earn" ? "text-emerald-600" : "text-[#D4496B]"}`}>
                        {item.type === "earn" ? "+" : ""}{item.points} pts
                      </div>
                    </div>
                  ))}
                  {pointsHistory.length > 5 && (
                    <div className="p-2.5 text-center bg-[#FFF8FA]/50">
                      <p className="text-[11px] text-[#825B66]">ดูประวัติทั้งหมดได้ที่หน้าร้าน</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* My Coupons */}
            {myCoupons.length > 0 && (
              <div className="space-y-3">
                <h4 className="font-semibold text-[#2C1E23] text-sm flex items-center gap-2">
                  <Gift size={16} className="text-[#E86A82]" /> คูปองของฉัน
                </h4>
                <div className="grid gap-2.5">
                  {myCoupons.map(coupon => (
                    <div key={coupon.id} className="bg-white rounded-2xl p-4 border border-[#FAD4DF] shadow-2xs flex items-center gap-3.5 relative overflow-hidden">
                      <div className="absolute top-0 left-0 w-1.5 h-full bg-[#E86A82]"></div>
                      <div className="w-10 h-10 bg-[#FFF0F4] border border-[#FCD6DF] rounded-xl flex items-center justify-center text-[#D4496B] font-bold text-base shrink-0">
                        %
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-[#2C1E23] text-xs truncate">{coupon.rewards?.title}</p>
                        <p className="text-[11px] text-[#825B66] mt-0.5">แจ้งช่างตอนชำระเงินที่ร้านเพื่อใช้คูปองนี้</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rewards Catalog */}
            <div className="space-y-3">
              <h4 className="font-semibold text-[#2C1E23] text-sm flex items-center gap-2">
                <Star size={16} className="text-amber-500 fill-amber-500" /> แลกของรางวัล
              </h4>
              <div className="grid gap-3">
                {rewards.length === 0 ? (
                  <div className="text-center p-6 bg-white rounded-2xl border border-dashed border-[#FAD4DF]">
                    <p className="text-xs text-[#825B66]">ยังไม่มีรายการของรางวัลให้แลกในขณะนี้</p>
                  </div>
                ) : (
                  rewards.map(reward => {
                    const canRedeem = points >= reward.points_required;
                    return (
                      <div key={reward.id} className={`bg-white rounded-2xl p-4 border transition-all shadow-2xs ${canRedeem ? "border-[#FAD4DF]" : "border-[#F0E6EA] opacity-75"}`}>
                        <div className="flex justify-between items-start mb-2.5">
                          <div>
                            <p className="font-semibold text-[#2C1E23] text-xs">{reward.title}</p>
                            {reward.description && <p className="text-[11px] text-[#825B66] mt-0.5">{reward.description}</p>}
                          </div>
                          <div className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${canRedeem ? "bg-[#FFF0F4] text-[#D4496B] border border-[#FCD6DF]" : "bg-slate-100 text-slate-500"}`}>
                            ใช้ {reward.points_required} แต้ม
                          </div>
                        </div>
                        <button 
                          onClick={() => handleRedeem(reward)}
                          disabled={!canRedeem || redeeming}
                          className={`w-full py-2.5 rounded-xl text-xs font-medium transition-all ${
                            canRedeem 
                              ? "bg-[#E86A82] hover:bg-[#D95770] text-white shadow-2xs active:scale-[0.99]" 
                              : "bg-slate-100 text-slate-400 cursor-not-allowed"
                          }`}
                        >
                          {canRedeem ? "แลกคูปองนี้" : `ขาดอีก ${reward.points_required - points} แต้ม`}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* เขียนรีวิว */}
            <div className="bg-white rounded-2xl border border-[#FAD4DF] overflow-hidden p-5 shadow-2xs space-y-4">
              <h4 className="font-semibold text-[#2C1E23] text-sm flex items-center gap-2">
                <Star size={16} className="text-[#E86A82] fill-[#E86A82]" />
                รีวิวความประทับใจ
              </h4>
              {hasReviewed ? (
                <div className="bg-[#FFF0F4] text-[#D4496B] border border-[#FCD6DF] p-4 rounded-xl text-center text-xs font-medium">
                  ขอบคุณสำหรับรีวิวของคุณค่ะ 💕 ความคิดเห็นของคุณช่วยให้เราพัฒนาบริการให้ดียิ่งขึ้น
                </div>
              ) : (
                <form onSubmit={handleSubmitReview} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#2C1E23] mb-2">ให้คะแนนร้านทำเล็บของเรา</label>
                    <div className="flex gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                            rating >= star ? "bg-amber-100 text-amber-500 border border-amber-200" : "bg-[#FFF8FA] text-slate-300 border border-[#FAD4DF] hover:bg-[#FFF0F4]"
                          }`}
                        >
                          <Star size={18} className={rating >= star ? "fill-amber-400 text-amber-500" : ""} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#2C1E23] mb-1.5">ความรู้สึกและข้อเสนอแนะ</label>
                    <textarea 
                      required
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="เขียนรีวิวผลงานหรือความประทับใจให้เราได้เลยนะคะ..."
                      className="w-full p-3 bg-[#FFF8FA] border border-[#FAD4DF] rounded-xl focus:ring-1 focus:ring-[#E86A82] outline-none transition-all text-xs text-[#2C1E23] placeholder:text-[#B89DA4] min-h-[85px]"
                    />
                  </div>
                  <button 
                    type="submit" 
                    disabled={submittingReview || !comment.trim()}
                    className="w-full bg-[#E86A82] hover:bg-[#D95770] text-white font-medium text-xs tracking-wide py-3 rounded-xl transition-colors disabled:opacity-50 shadow-2xs"
                  >
                    {submittingReview ? "กำลังส่งรีวิว..." : "ส่งรีวิว"}
                  </button>
                </form>
              )}
            </div>

            {/* ข้อมูลสมาชิก */}
            <div className="bg-white rounded-2xl border border-[#FAD4DF] overflow-hidden shadow-2xs">
              <div className="p-4 border-b border-[#FAD4DF] bg-[#FFF8FA]/50">
                <h4 className="font-semibold text-[#2C1E23] text-xs">ข้อมูลสมาชิก</h4>
              </div>
              <div className="p-4 space-y-3.5 divide-y divide-[#FFF0F4]">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#FFF0F4] border border-[#FCD6DF] flex items-center justify-center text-[#D4496B]">
                    <Phone size={14} />
                  </div>
                  <div>
                    <p className="text-[10px] text-[#825B66] font-medium">เบอร์โทรศัพท์</p>
                    <p className="text-xs font-semibold text-[#2C1E23]">{customer.phone || "-"}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 pt-3.5">
                  <div className="w-8 h-8 rounded-xl bg-[#FFF0F4] border border-[#FCD6DF] flex items-center justify-center text-[#D4496B]">
                    <Calendar size={14} />
                  </div>
                  <div>
                    <p className="text-[10px] text-[#825B66] font-medium">วันที่สมัคร</p>
                    <p className="text-xs font-semibold text-[#2C1E23]">{new Date(customer.created_at).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                  </div>
                </div>
                {customer.notes && (
                  <div className="flex items-center gap-3 pt-3.5">
                    <div className="w-8 h-8 rounded-xl bg-[#FFF0F4] border border-[#FCD6DF] flex items-center justify-center text-[#D4496B]">
                      <User size={14} />
                    </div>
                    <div>
                      <p className="text-[10px] text-[#825B66] font-medium">บันทึกช่วยจำ</p>
                      <p className="text-xs font-semibold text-[#2C1E23]">{customer.notes}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
            
          </div>
        )}
      </main>
    </div>
  );
}

export default function MemberPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FFF8FA] flex items-center justify-center"><Loader2 className="animate-spin text-[#E86A82]" size={32} /></div>}>
      <MemberContent />
    </Suspense>
  );
}

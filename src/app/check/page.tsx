"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Search, Loader2, CalendarDays } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { supabase } from "@/lib/supabase-browser";

export default function CheckBookingPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;

    setLoading(true);
    try {
      // ค้นหาคิวจากรหัสการจอง
      const { data, error } = await supabase
        .from("bookings")
        .select("booking_code")
        .eq("booking_code", code.trim().toUpperCase())
        .single();

      if (error || !data) {
        // ลองค้นหาจากเบอร์โทร (ดึงคิวล่าสุด)
        const { data: phoneData, error: phoneError } = await supabase
          .from("customers")
          .select("id, bookings(booking_code, created_at)")
          .eq("phone", code.trim())
          .single();
          
        if (!phoneError && phoneData && phoneData.bookings && phoneData.bookings.length > 0) {
          // เรียงตามวันที่สร้างล่าสุด
          const latestBooking = (phoneData.bookings as any[]).sort((a, b) => 
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          )[0];
          router.push(`/book/${latestBooking.booking_code}`);
          return;
        }

        toast.error("ไม่พบข้อมูลคิว หรือรหัสไม่ถูกต้อง");
      } else {
        router.push(`/book/${data.booking_code}`);
      }
    } catch {
      toast.error("เกิดข้อผิดพลาดในการค้นหา");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFF8FA] text-[#2C1E23] p-5 font-sans selection:bg-[#FCE4EC]">
      <Toaster position="top-center" />
      
      <header className="max-w-md mx-auto flex items-center gap-3 mb-6 pt-2">
        <button 
          onClick={() => router.push('/')} 
          className="w-9 h-9 rounded-full bg-white border border-[#FAD4DF] flex items-center justify-center text-[#D4496B] hover:bg-[#FFF0F4] transition-colors shadow-2xs"
        >
          <ChevronLeft size={18} />
        </button>
        <div>
          <h1 className="text-lg font-semibold text-[#2C1E23]">ค้นหาคิวของคุณ</h1>
          <p className="text-xs text-[#825B66]">ตรวจสอบสถานะ หรือจัดการคิวนัดหมาย</p>
        </div>
      </header>

      <main className="max-w-md mx-auto">
        <div className="bg-white rounded-2xl p-6 shadow-2xs border border-[#FAD4DF] text-center">
          <div className="w-14 h-14 bg-[#FFF0F4] border border-[#FCD6DF] rounded-2xl flex items-center justify-center mx-auto mb-4 text-[#D4496B]">
            <CalendarDays size={24} />
          </div>
          
          <h2 className="text-sm font-semibold text-[#2C1E23] mb-1">
            กรอกรหัสการจอง หรือเบอร์โทรศัพท์
          </h2>
          <p className="text-xs text-[#825B66] mb-5">
            ระบบจะค้นหาคิวนัดหมายล่าสุดให้คุณทันที
          </p>

          <form onSubmit={handleCheck} className="space-y-4">
            <div className="relative">
              <input 
                type="text" 
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="เช่น BKG-XXXX หรือ 0812345678"
                className="w-full px-4 py-3.5 bg-[#FFF8FA] border border-[#FAD4DF] rounded-xl text-center text-base tracking-wider font-semibold text-[#2C1E23] focus:outline-none focus:ring-1 focus:ring-[#E86A82] focus:border-[#E86A82] uppercase transition-all placeholder:text-[#B89DA4] placeholder:font-normal placeholder:tracking-normal"
                required
              />
            </div>
            
            <button 
              type="submit" 
              disabled={loading || !code.trim()}
              className="w-full py-3.5 bg-[#E86A82] text-white font-medium text-xs tracking-wide rounded-xl shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 hover:bg-[#D95770] active:scale-[0.99] transition-all"
            >
              {loading ? <><Loader2 size={16} className="animate-spin" /> กำลังค้นหาข้อมูลคิว...</> : <><Search size={16} /> ค้นหาคิวนัดหมาย</>}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

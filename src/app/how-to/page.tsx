"use client";

import { useState } from "react";
import Link from "next/link";
import { 
  ArrowLeft, CalendarDays, UserCheck, ShieldCheck, 
  HelpCircle, ChevronDown, ChevronUp, Play, ArrowRight,
  Sparkles, MessageCircle, Gift
} from "lucide-react";

export default function HowToPage() {
  const [showVideo, setShowVideo] = useState(false);
  const [activeFaq, setActiveFaq] = useState<number | null>(null);

  const steps = [
    {
      num: "01",
      icon: <CalendarDays className="w-5 h-5 text-[#D4496B]" />,
      title: "เลือกวันและเวลาที่สะดวก",
      desc: "ดูตารางคิวว่างบนหน้าเว็บ จุดสีเขียวคือคิวว่าง สามารถเลือกวันที่และเวลาที่ต้องการได้ตลอด 24 ชั่วโมง",
      tip: "แนะนำจองล่วงหน้า 1-2 วันเพื่อล็อกเวลาที่ต้องการ"
    },
    {
      num: "02",
      icon: <UserCheck className="w-5 h-5 text-[#D4496B]" />,
      title: "กรอกข้อมูลและเบอร์โทร",
      desc: "ระบุชื่อและเบอร์โทรศัพท์สำหรับติดต่อ ระบบจะผูกเบอร์เข้ากับระบบสมาชิกสะสมแต้มให้อัตโนมัติทันที",
      tip: "สะสมแต้มอัตโนมัติ ไม่ต้องกรอกใบสมัคร"
    },
    {
      num: "03",
      icon: <ShieldCheck className="w-5 h-5 text-[#D4496B]" />,
      title: "ชำระมัดจำและยืนยันคิว",
      desc: "สแกน PromptPay เพื่อชำระมัดจำล็อกคิว จากนั้นแนบรูปสลิปในเว็บเพื่อให้ระบบตรวจสอบอัตโนมัติ หรือกดส่งผ่าน LINE ให้ช่างตรวจสอบแทนได้เช่นกัน",
      tip: "ยอดมัดจำจะถูกนำไปหักลบจากค่าบริการจริงหน้าร้านเต็มจำนวน"
    }
  ];

  const faqs = [
    {
      q: "ทำไมถึงต้องมีค่ามัดจำในการจองคิว?",
      a: "ค่ามัดจำเป็นการล็อกเวลาของช่างไว้ให้คุณลูกค้าโดยเฉพาะ เพื่อไม่ให้ผู้อื่นจองซ้อน โดยยอดมัดจำนี้จะถูกนำไปหักลดจากค่าทำเล็บจริงหน้าร้านเต็มจำนวนค่ะ"
    },
    {
      q: "มีแบบเล็บที่อยากได้ (เรฟ) ส่งให้ช่างดูได้ทางไหน?",
      a: "คุณลูกค้าสามารถส่งรูปเรฟหรือลายเล็บที่ต้องการผ่านแชต LINE ของร้านได้เลยค่ะ ช่างจะช่วยประเมินเวลาและความยากง่าย รวมถึงเตรียมสีและอุปกรณ์ไว้ให้ล่วงหน้าค่ะ"
    },
    {
      q: "ระบบสะสมแต้มใช้งานอย่างไร แลกอะไรได้บ้าง?",
      a: "ทุกครั้งที่มาทำเล็บ ระบบจะบันทึกแต้มสะสมให้อัตโนมัติตามเบอร์โทรศัพท์ คุณลูกค้าสามารถเปิดดูแต้มและกดแลกคูปองส่วนลด 50-100 บาท หรือของรางวัลได้ในหน้า 'บัตรสะสมแต้ม' ค่ะ"
    },
    {
      q: "ถ้าติดธุระด่วน สามารถเลื่อนหรือยกเลิกคิวได้ไหม?",
      a: "สามารถแจ้งเลื่อนคิวได้ล่วงหน้าอย่างน้อย 24 ชั่วโมง โดยกดจัดการในเมนู 'เช็คสถานะคิว' หรือทักแจ้งช่างทาง LINE ได้เลยค่ะ (กรณีเลื่อนตามกำหนดจะรักษาสิทธิ์มัดจำไว้ให้ค่ะ)"
    }
  ];

  return (
    <div className="min-h-screen bg-[#FFF8FA] text-[#2C1E23] pb-24 font-sans selection:bg-[#FCE4EC]">
      <div className="max-w-md mx-auto px-5 py-6 space-y-6">

        {/* Top Header */}
        <div className="flex items-center gap-3 pt-2">
          <Link 
            href="/" 
            className="w-9 h-9 rounded-full bg-white border border-[#FAD4DF] flex items-center justify-center text-[#D4496B] hover:bg-[#FFF0F4] transition-colors shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#2C1E23]">
              ขั้นตอนการจองคิว
            </h1>
            <p className="text-xs text-[#825B66]">
              เข้าใจง่ายใน 3 ขั้นตอน สบายใจ ปลอดภัย ล็อกคิวแน่นอน
            </p>
          </div>
        </div>

        {/* 3 Visual Steps */}
        <section className="space-y-3">
          {steps.map((st, i) => (
            <div 
              key={i} 
              className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs relative overflow-hidden"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFF0F4] border border-[#FCD6DF] flex items-center justify-center shrink-0">
                  {st.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-bold text-[#E86A82] tracking-wider">
                      ขั้นตอน {st.num}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#2C1E23] mb-1">
                    {st.title}
                  </h3>
                  <p className="text-xs text-[#684550] leading-relaxed">
                    {st.desc}
                  </p>
                  <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF5F8] border border-[#FAD4DF] text-[11px] text-[#D4496B] font-medium">
                    <Sparkles size={11} />
                    <span>{st.tip}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </section>

        {/* FAQ Section */}
        <section className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-[#FAD4DF]">
            <HelpCircle size={16} className="text-[#E86A82]" />
            <h2 className="text-sm font-semibold text-[#2C1E23]">
              คำถามที่พบบ่อย (FAQ)
            </h2>
          </div>

          <div className="divide-y divide-[#FAD4DF]/60">
            {faqs.map((faq, idx) => {
              const isOpen = activeFaq === idx;
              return (
                <div key={idx} className="py-2.5 first:pt-1 last:pb-0">
                  <button
                    type="button"
                    onClick={() => setActiveFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between text-left gap-2 py-1 text-xs font-semibold text-[#2C1E23] hover:text-[#E86A82] transition-colors"
                  >
                    <span>{faq.q}</span>
                    {isOpen ? <ChevronUp size={14} className="shrink-0 text-[#825B66]" /> : <ChevronDown size={14} className="shrink-0 text-[#825B66]" />}
                  </button>
                  {isOpen && (
                    <p className="text-xs text-[#684550] mt-1.5 leading-relaxed bg-[#FFF5F8] p-3 rounded-xl border border-[#FAD4DF]">
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Optional Video Toggle (ไม่เกะกะสายตา) */}
        <section className="bg-white rounded-2xl border border-[#FAD4DF] p-4 text-center">
          <button
            type="button"
            onClick={() => setShowVideo(!showVideo)}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#825B66] hover:text-[#E86A82] transition-colors"
          >
            <Play size={13} className="text-[#E86A82]" />
            <span>{showVideo ? "ซ่อนคลิปวิดีโอสาธิต" : "ดูคลิปสาธิตขั้นตอนการจอง (กดเพื่อเปิด)"}</span>
          </button>

          {showVideo && (
            <div className="mt-3 aspect-video rounded-xl overflow-hidden border border-[#FAD4DF]">
              <iframe
                className="w-full h-full"
                src="https://www.youtube.com/embed/OvTBX1JmNB4"
                title="วิธีการจองคิวทำเล็บ - Antoinette Nail"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}
        </section>

        {/* Direct Booking CTA */}
        <div className="pt-2">
          <Link
            href="/book"
            className="w-full flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl bg-[#E86A82] text-white text-sm font-medium hover:bg-[#D95770] active:scale-[0.99] transition-all shadow-sm"
          >
            <span>พร้อมทำเล็บแล้ว จองคิวเลย</span>
            <ArrowRight size={16} />
          </Link>
        </div>

      </div>
    </div>
  );
}

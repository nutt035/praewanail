import { MapPin, Camera, Star, BookOpen, CalendarHeart, Award, Search, HelpCircle, ChevronRight, Clock, ArrowRight, ExternalLink, CheckCircle2 } from "lucide-react";
import Script from "next/script";
import { supabase } from "@/lib/supabase-browser";
import { ShopSettings, Promotion, settingsToMap, DEFAULT_SETTINGS, PUBLIC_SHOP_SETTING_KEYS, Review, Service } from "@/lib/types";
import Link from "next/link";
import CustomerCalendar from "@/components/CustomerCalendar";
import LiffRedirectHandler from "@/components/LiffRedirectHandler";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function getSettings(): Promise<Record<string, string>> {
  const { data } = await supabase.from("shop_settings").select("*").in("key", [...PUBLIC_SHOP_SETTING_KEYS]);
  if (data && data.length > 0) return { ...DEFAULT_SETTINGS, ...settingsToMap(data as ShopSettings[]) };
  return DEFAULT_SETTINGS;
}

async function getServices(): Promise<Service[]> {
  const { data } = await supabase
    .from("services")
    .select("*")
    .order("category", { ascending: true })
    .order("price", { ascending: true });
  return (data as Service[]) || [];
}

async function getActivePromotions(): Promise<Promotion[]> {
  const today = new Date().toISOString().split("T")[0];
  const { data } = await supabase
    .from("promotions")
    .select("*")
    .eq("is_active", true)
    .or(`valid_from.is.null,valid_from.lte.${today}`)
    .or(`valid_to.is.null,valid_to.gte.${today}`)
    .order("created_at", { ascending: false });
  return (data as Promotion[]) || [];
}

async function getReviews(): Promise<Review[]> {
  const { data } = await supabase
    .from("reviews")
    .select("*, customers(name)")
    .eq("is_published", true)
    .order("created_at", { ascending: false })
    .limit(10);
  return (data as Review[]) || [];
}

async function getGalleryPreview(): Promise<any[]> {
  try {
    const { data } = await supabase.from("shop_settings").select("value").eq("key", "gallery_images").single();
    if (data && data.value) {
      const parsed = JSON.parse(data.value);
      return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
    }
  } catch (e) {
    console.error("Error loading gallery preview:", e);
  }
  return [];
}

export default async function Home() {
  const [settings, services, promotions, reviews, galleryImages] = await Promise.all([
    getSettings(),
    getServices(),
    getActivePromotions(),
    getReviews(),
    getGalleryPreview()
  ]);

  const isSameTime = settings.weekday_open_time === settings.weekend_open_time && settings.weekday_close_time === settings.weekend_close_time;

  // คัดเลือกรายการบริการเด่นจริงจากฐานข้อมูล
  const popularServices = services.filter(s => 
    ["ทาสีเจล (มือ)", "ต่อpvcชิดโคน", "ทาสีลูกแก้ว", "ทาสีไซรัป", "ทาสีเจล (เท้า)", "ล้างสีเจล"].includes(s.name)
  );
  const displayServices = popularServices.length > 0 ? popularServices : services.slice(0, 6);

  return (
    <div className="min-h-screen bg-[#FFF8FA] text-[#2C1E23] pb-24 font-sans selection:bg-[#FCE4EC]">
      <LiffRedirectHandler />

      {/* Header — Editorial Clean & Authentic Salon Brand */}
      <header className="bg-white border-b border-[#FAD4DF] pt-8 pb-7 px-5 sticky top-0 z-30">
        <div className="max-w-md mx-auto flex flex-col items-center text-center">
          
          {/* Logo */}
          <div className="w-20 h-20 rounded-full bg-white border border-[#FAD4DF] p-1 shadow-[0_2px_12px_rgba(183,110,121,0.08)] overflow-hidden flex items-center justify-center mb-3">
            <img 
              src="/logo.png" 
              alt="Antoinette Nail" 
              className="w-full h-full object-contain rounded-full"
            />
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-[#2C1E23]">
            {settings.shop_name || "Antoinette Nail"}
          </h1>
          <p className="text-xs text-[#825B66] mt-1 font-normal tracking-wide">
            ร้านทำเล็บและเพนต์เล็บ รังสิต คลอง 3
          </p>

          {/* Operating hours & Location bar */}
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-xs text-[#825B66]">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF0F4] border border-[#FCD6DF] text-[11px] font-medium text-[#D4496B]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D4496B]"></span>
              {isSameTime ? (
                <span>เปิด {settings.weekday_open_time || settings.open_time} – {settings.weekday_close_time || settings.close_time} น.</span>
              ) : (
                <span>จ-ศ {settings.weekday_open_time || settings.open_time}–{settings.weekday_close_time || settings.close_time} | ส-อา {settings.weekend_open_time || settings.open_time}–{settings.weekend_close_time || settings.close_time}</span>
              )}
            </span>

            <a
              href="https://maps.app.goo.gl/4i5Ga8vDcKhKrSWd8"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#FAD4DF] text-[11px] text-[#825B66] hover:text-[#2C1E23] hover:border-[#D6C2C6] transition-colors"
            >
              <MapPin size={12} className="text-[#E86A82]" />
              <span>ซอย 1/5 หมู่บ้านพฤกษา บี</span>
            </a>
          </div>

        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-6 space-y-7">

        {/* Hero Booking Card — Confident, Non-wrapping, Premium Dusty Rose Accent */}
        <section>
          <div className="bg-white rounded-2xl border border-[#FAD4DF] p-6 shadow-[0_4px_24px_rgba(183,110,121,0.06)] flex flex-col gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E86A82] mb-1">
                Online Reservation
              </p>
              <h2 className="text-xl font-semibold text-[#2C1E23]">
                จองคิวทำเล็บออนไลน์
              </h2>
              <p className="text-xs text-[#825B66] mt-1 leading-relaxed">
                เช็คคิวว่าง เลือกช่าง เลือกลาย และจองเวลาที่สะดวกได้ทันที
              </p>
            </div>

            <Link
              href="/book"
              className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#E86A82] text-white text-sm font-medium hover:bg-[#D95770] active:scale-[0.99] transition-all shadow-sm"
            >
              <span>เลือกวันและเวลาจองคิว</span>
              <ArrowRight size={16} />
            </Link>

            <div className="pt-0.5 text-center">
              <Link
                href="/how-to"
                className="inline-flex items-center gap-1.5 text-xs text-[#825B66] hover:text-[#D4496B] transition-colors"
              >
                <HelpCircle size={13} className="text-[#E86A82]" />
                <span>จองครั้งแรก? ดูขั้นตอนการจอง & คำถามที่พบบ่อย</span>
                <ChevronRight size={13} />
              </Link>
            </div>
          </div>
        </section>

        {/* Real Lookbook — ภาพถ่ายผลงานจริงของร้าน */}
        {galleryImages.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#2C1E23]">
                  ผลงานลายเล็บ
                </h2>
                <p className="text-xs text-[#825B66]">ตัวอย่างผลงานจริงจากทางร้าน</p>
              </div>
              <Link href="/gallery" className="text-xs text-[#E86A82] hover:underline font-medium">
                ดูทั้งหมด
              </Link>
            </div>

            <div className="flex overflow-x-auto gap-3.5 pb-2 snap-x snap-mandatory -mx-4 px-4 hide-scrollbar">
              {galleryImages.map((img: any, idx: number) => (
                <div
                  key={img.id || idx}
                  className="snap-center shrink-0 w-[170px] bg-white rounded-xl border border-[#FAD4DF] overflow-hidden flex flex-col group shadow-2xs"
                >
                  <div className="relative aspect-[4/5] bg-[#F7F2F3] overflow-hidden">
                    <img
                      src={img.url}
                      alt={img.tags?.join(", ") || "ผลงานทำเล็บ Antoinette Nail"}
                      className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                      loading="lazy"
                    />
                  </div>
                  <div className="p-3 flex flex-col justify-between flex-1 gap-2.5">
                    <div className="flex flex-wrap gap-1">
                      {img.tags && img.tags.slice(0, 2).map((tag: string, tIdx: number) => (
                        <span key={tIdx} className="text-[10px] font-normal px-2 py-0.5 rounded-md bg-[#FFF0F4] text-[#D4496B]">
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <Link
                      href={`/book?notes=${encodeURIComponent(img.tags && img.tags.length > 0 ? `จองลายสไตล์: ${img.tags.join(', ')}` : "จองลายในหน้าแรก")}`}
                      className="text-center py-1.5 rounded-lg border border-[#FAD4DF] text-[11px] font-medium text-[#7A3E4B] hover:bg-[#E86A82] hover:text-white hover:border-[#E86A82] transition-all"
                    >
                      จองทำลายนี้
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Treatment Menu — ดึงรายการจริงจากฐานข้อมูล Supabase */}
        <section className="bg-white rounded-2xl border border-[#FAD4DF] p-5 shadow-2xs space-y-3.5">
          <div className="flex items-center justify-between pb-3 border-b border-[#FAD4DF]">
            <div>
              <h2 className="text-sm font-semibold text-[#2C1E23]">
                บริการยอดนิยม
              </h2>
              <p className="text-[11px] text-[#825B66]">ราคาจริงตามระบบของร้าน Antoinette Nail</p>
            </div>
            <Link href="/services" className="text-xs text-[#E86A82] hover:underline font-medium">
              ดูเมนูทั้งหมด ({services.length})
            </Link>
          </div>

          <div className="space-y-2">
            {displayServices.map((service) => (
              <Link 
                key={service.id}
                href="/services"
                className="flex items-center justify-between py-2 px-2.5 rounded-lg hover:bg-[#FFF0F4] transition-colors"
              >
                <div>
                  <p className="text-xs font-medium text-[#2C1E23]">{service.name}</p>
                  <p className="text-[10px] text-[#825B66] mt-0.5">
                    {service.category || "บริการทำเล็บ"} · ใช้เวลาประมาณ {service.duration} นาที
                  </p>
                </div>
                <div className="text-right shrink-0 ml-3">
                  <span className="text-xs font-semibold text-[#D4496B]">
                    {service.price > 0 ? `฿${service.price.toLocaleString("th-TH")}` : service.price_per_finger ? `฿${service.price_per_finger}/${service.unit_name || "นิ้ว"}` : "ตามแบบ"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Quick Utilities — เช็คคิว, บัตรสะสมแต้ม & วิธีใช้งาน */}
        <section className="grid grid-cols-3 gap-2.5">
          <Link
            href="/check"
            className="bg-white p-3.5 rounded-xl border border-[#FAD4DF] shadow-2xs hover:border-[#E86A82] transition-all flex flex-col justify-between min-h-[92px]"
          >
            <div className="w-7 h-7 rounded-lg bg-[#FFF0F4] text-[#D4496B] flex items-center justify-center">
              <Search size={15} />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#2C1E23]">เช็คสถานะคิว</p>
              <p className="text-[10px] text-[#825B66] mt-0.5">ตรวจสอบนัดหมาย</p>
            </div>
          </Link>

          <Link
            href="/member"
            className="bg-white p-3.5 rounded-xl border border-[#FAD4DF] shadow-2xs hover:border-[#E86A82] transition-all flex flex-col justify-between min-h-[92px]"
          >
            <div className="w-7 h-7 rounded-lg bg-[#FFF0F4] text-[#D4496B] flex items-center justify-center">
              <Award size={15} />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#2C1E23]">บัตรสะสมแต้ม</p>
              <p className="text-[10px] text-[#825B66] mt-0.5">รับสิทธิประโยชน์</p>
            </div>
          </Link>

          <Link
            href="/how-to"
            className="bg-white p-3.5 rounded-xl border border-[#FAD4DF] shadow-2xs hover:border-[#E86A82] transition-all flex flex-col justify-between min-h-[92px]"
          >
            <div className="w-7 h-7 rounded-lg bg-[#FFF0F4] text-[#D4496B] flex items-center justify-center">
              <BookOpen size={15} />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#2C1E23]">วิธีจอง & FAQ</p>
              <p className="text-[10px] text-[#825B66] mt-0.5">3 ขั้นตอนง่ายๆ</p>
            </div>
          </Link>
        </section>

        {/* Active Promotions (ถ้ามี) */}
        {promotions.length > 0 && (
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-[#2C1E23]">
                สิทธิพิเศษประจำเดือน
              </h2>
              <p className="text-xs text-[#825B66]">สำหรับลูกค้าที่จองคิวผ่านระบบออนไลน์</p>
            </div>

            <div className="flex overflow-x-auto gap-3 pb-2 snap-x snap-mandatory -mx-4 px-4 hide-scrollbar">
              {promotions.map((promo) => (
                <div 
                  key={promo.id} 
                  className="snap-center shrink-0 w-[270px] bg-white rounded-xl border border-[#FAD4DF] p-4 shadow-2xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-semibold text-[#2C1E23] text-xs line-clamp-1">{promo.title}</h3>
                      {promo.promotion_type === "discount" && promo.price > 0 && (
                        <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FFF0F4] text-[#D4496B] border border-[#FCD6DF]">
                          ลด ฿{promo.price.toLocaleString("th-TH")}
                        </span>
                      )}
                      {(promo.promotion_type === "buffet" || promo.promotion_type === "bundle") && promo.price > 0 && (
                        <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FFF0F4] text-[#D4496B] border border-[#FCD6DF]">
                          ฿{promo.price.toLocaleString("th-TH")}
                        </span>
                      )}
                    </div>
                    {promo.description && (
                      <p className="text-[11px] text-[#825B66] mb-3 line-clamp-2 leading-relaxed">
                        {promo.description}
                      </p>
                    )}
                  </div>
                  <div className="pt-2.5 border-t border-[#FAD4DF] flex items-center justify-between text-xs">
                    <span className="text-[#9C8C90] text-[11px]">
                      {promo.valid_to ? `ถึง ${new Date(promo.valid_to).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}` : "ไม่มีวันหมดอายุ"}
                    </span>
                    <Link href="/book" className="font-medium text-[#E86A82] hover:underline">
                      จองสิทธิ์นี้
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Customer Calendar — เช็คคิวว่าง */}
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-[#2C1E23]">
              ตารางคิวว่าง
            </h2>
            <p className="text-xs text-[#825B66]">กดเลือกวันที่เพื่อตรวจสอบจำนวนคิวว่างในแต่ละวัน</p>
          </div>
          <CustomerCalendar />
        </section>

        {/* Location & Map */}
        <section className="bg-white rounded-2xl border border-[#FAD4DF] shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-[#FAD4DF]">
            <h2 className="text-sm font-semibold text-[#2C1E23]">
              แผนที่ร้าน
            </h2>
            <p className="text-xs text-[#825B66] mt-0.5">40/67 ซอย 1/5 หมู่บ้านพฤกษา บี รังสิต คลอง 3</p>
          </div>
          <iframe
            title="แผนที่ร้าน Antoinette Nail"
            src="https://www.google.com/maps?q=14.0419604,100.6657903&z=16&output=embed"
            width="100%"
            height="200"
            loading="lazy"
            className="border-0 block w-full"
          />
          <a
            href="https://maps.app.goo.gl/4i5Ga8vDcKhKrSWd8"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 py-3 text-xs font-medium text-[#D4496B] bg-[#FFF0F4] hover:bg-[#FAD4DF] transition-colors"
          >
            <MapPin size={13} />
            เปิดนำทางใน Google Maps
          </a>
        </section>

        {/* Google Maps Reviews — ซิงค์สดอัตโนมัติจาก Google Maps ด้วย Elfsight Widget */}
        <section className="space-y-3">
          <div className="bg-white rounded-2xl border border-[#FAD4DF] p-3.5 shadow-2xs overflow-hidden">
            <Script src="https://elfsightcdn.com/platform.js" strategy="lazyOnload" />
            <div className="elfsight-app-656c3680-1581-40ee-86c1-441cba136b29" data-elfsight-app-lazy />
          </div>
        </section>

      </main>
    </div>
  );
}

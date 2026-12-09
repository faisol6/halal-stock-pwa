# Halal Stock Terminal · Mobile PWA

เวอร์ชัน **Public Mobile PWA** ของ [Halal Stock Terminal](https://github.com/faisol6/halal-stock-terminal) ออกแบบสำหรับใช้งานบนมือถือ (iPhone / Android) และ Deploy ฟรีบน **Vercel Hobby Plan (0 บาท)** โดยไม่มีฐานข้อมูลกลางและไม่เก็บข้อมูลพอร์ตการถือครอง

> สำคัญ: คะแนน โซนรับ-แนวต้าน และเช็กลิสต์เป็นเครื่องมือการศึกษา ไม่ใช่คำแนะนำลงทุน ผลคัดกรอง Halal จาก SEC เป็น preliminary screen โปรดตรวจเอกสารล่าสุดและผู้เชี่ยวชาญที่เชื่อถือได้

## สิ่งที่ระบบทำ

- **Mobile-first PWA**: ติดตั้งลงหน้าจอโฮมได้ทั้ง Android (ปุ่มติดตั้งแอป) และ iPhone (แชร์ → เพิ่มไปยังหน้าจอโฮม) พร้อมแถบนำทางด้านล่างสำหรับมือเดียว (**วันนี้ · วิเคราะห์ · หาหุ้น · Watchlist**)
- **Watchlist และผลตรวจ Halal ส่วนตัวในอุปกรณ์**: เก็บเฉพาะในเบราว์เซอร์/มือถือของคุณ (`localStorage`) แยกอิสระต่อผู้ใช้แม้เปิดเว็บเป็นสาธารณะ พร้อมปุ่ม **ส่งออก / นำเข้าไฟล์ JSON** (รองรับการนำเข้า Watchlist และผลตรวจ Halal จากไฟล์สำรองของเวอร์ชันคอมโดยตรง)
- **วิเคราะห์หุ้นครบชุด**:
  - โซนรับไม้ 1–2–3, แนวต้าน, จุดโครงสร้างเสีย, Weinstein Stage (เส้น 30 สัปดาห์), ความแข็งแกร่งเทียบ SPY/QQQ/กลุ่มอุตสาหกรรม, ข่าว 7 วัน, วันประกาศงบ และวันประชุม Fed
  - กราฟแท่งเทียนแบบโต้ตอบ + กรอบแนวโน้ม + แท่งโมเมนตัม + รูปแบบกราฟอัตโนมัติ 19 แบบ + ชั้นวิเคราะห์เทคนิค (Demand/Supply, BOS/CHoCH, RSI Divergence, EMA/VWAP, Multi-timeframe)
  - คัดกรอง Halal เบื้องต้นจาก SEC EDGAR + ฟอร์มบันทึกผลตรวจเองพร้อมปุ่มเปิดเทียบ Zoya / Musaffa / SEC EDGAR ใน 1 คลิก
  - เครื่องคำนวณขนาดไม้ (Position Sizing) และคำนวณกำไร-ขาดทุนพร้อมเรต USD/THB ล่าสุด
- **หน้าวันนี้**: สรุปเรื่องต้องดู, แจ้งเตือน Watchlist เข้าโซนรับ/ผ่านเช็กลิสต์, ปฏิทินข่าวแรง 45 วัน (งบ + Fed + CPI + การจ้างงาน), จัดอันดับความแข็งแกร่งเทียบ SPY, สรุป Watchlist, แผง Fed และเงินเฟ้อ/การจ้างงาน (BLS)
- **หน้าหาหุ้น (Stateless Batch)**:
  - **Stage 2 Scanner** และ **Market Event Watch / Catalyst Radar** (Daily & Weekly) เก็บความคืบหน้าและผลสแกนไว้ในอุปกรณ์ของคุณ ส่งตรวจเป็นชุดเล็ก ๆ ผ่าน Serverless API ได้โดยไม่ชน timeout

## วิธี Deploy ฟรีบน Vercel (0 บาท)

1. ไปที่ [vercel.com](https://vercel.com) → กด **Add New → Project** → เลือก repo `faisol6/halal-stock-pwa`
2. ในหัวข้อ **Environment Variables** เพิ่มตัวแปรเดียว:
   ```dotenv
   SEC_USER_AGENT=HalalStockPWA/1.0 your-real-email@example.com
   ```
   *(จำเป็นสำหรับดึงงบการเงินและข้อมูล Halal จาก SEC EDGAR; ห้ามตั้งชื่อขึ้นต้นด้วย `NEXT_PUBLIC_`)*
3. กด **Deploy** — เสร็จแล้วจะได้ลิงก์ `https://...vercel.app` สำหรับเปิดบนมือถือและติดตั้งเป็น PWA ได้ทันที

## รันบนเครื่อง (พัฒนา / ทดสอบ)

```bash
npm install
cp .env.example .env.local
npm run dev
```

ตรวจสอบระบบ:

```bash
npm test
npm run lint
npm run build
```

## ข้อจำกัดของเวอร์ชัน Public / Serverless

- ไม่มีหน้าพอร์ตการถือครอง, จุดตัดขาดทุนของพอร์ต, ชำระล้างปันผล, บันทึกผลหลังขาย, Telegram แจ้งเตือนเบื้องหลัง และ Alpaca IEX WebSocket (ใช้ Auto-refresh ราคาทุก 15 วินาทีช่วงตลาดเปิดแทน)
- Service Worker ไม่แคช `/api/*` เพื่อไม่ให้แสดงราคาหุ้นเก่าหลอกตาเป็นราคาสด
- ข้อมูลราคา/ข่าวใช้ Yahoo Finance public endpoint และ BLS API v1 ซึ่งอาจล่าช้าหรือถูกจำกัดความถี่ชั่วคราวได้บน IP ของ Cloud

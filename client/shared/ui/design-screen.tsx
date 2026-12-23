import { Button, type ButtonVariant } from "./button";

const VARIANTS: readonly ButtonVariant[] = ["primary", "secondary"];

/** Component sheet, dev only (the route returns 404 in production). Every button is the real one. */
export function DesignScreen() {
  return (
    <main className="mx-auto w-full max-w-120 px-4 py-8 md:py-12">
      <h1 className="mb-2 font-heading text-h1 font-bold">Design · ปุ่ม</h1>
      <p className="mb-8 text-small text-muted">
        state ที่ต้องใช้เมาส์หรือคีย์บอร์ดดูที่ปุ่ม "ปกติ": hover = วางเมาส์ · pressed = กดค้าง · focus
        = กด Tab
      </p>
      <div className="flex flex-col gap-8">
        {VARIANTS.map((variant) => (
          <section key={variant} aria-labelledby={`variant-${variant}`}>
            <h2 id={`variant-${variant}`} className="mb-4 font-heading text-h2 font-semibold">
              {variant}
            </h2>
            <div className="flex flex-wrap gap-4">
              <Button variant={variant}>ปกติ</Button>
              <Button variant={variant} disabled>
                ปิดใช้งาน
              </Button>
              <Button variant={variant} loading>
                กำลังส่ง
              </Button>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}

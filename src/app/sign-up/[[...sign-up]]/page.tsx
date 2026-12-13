import SignUpForm from "@/components/auth/SignUpForm";
import ThemeTogglerTwo from "@/components/common/ThemeTogglerTwo";
import { ThemeProvider } from "@/context/ThemeContext";
import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create account | Ascendry",
  description: "Create your inventory management account",
};

export default function SignUp() {
  return (
    <div className="relative z-1 bg-white p-6 dark:bg-gray-950 sm:p-0">
      <ThemeProvider>
        <div className="relative flex h-screen w-full flex-col justify-center lg:flex-row dark:bg-gray-950 sm:p-0">
          <SignUpForm />
          <div className="hidden h-full w-full items-center bg-brand-700 lg:grid lg:w-1/2">
            <div className="relative z-1 mx-auto max-w-sm px-10">
              <Link href="/" className="block">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-500 text-white"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><path d="M12 4.5V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M18.5 15.5 16.2 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M5.5 15.5 7.8 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></span>
                  <span className="text-[26px] leading-none font-bold tracking-tight text-white">
                    Ascendry
                  </span>
                </div>
                <div className="mt-2.5 text-theme-sm text-brand-200">
                  Fleet · Rentals · Capacity
                </div>
              </Link>
              <p className="mt-8 text-[14px] leading-relaxed text-brand-100">
                A scooter goes out, its position keeps reporting, and what is
                left to rent follows by itself. One system, from the station
                forecourt to the month&rsquo;s revenue.
              </p>
            </div>
          </div>
          <div className="fixed bottom-6 right-6 z-50 hidden sm:block">
            <ThemeTogglerTwo />
          </div>
        </div>
      </ThemeProvider>
    </div>
  );
}

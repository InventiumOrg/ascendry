import SignUpForm from "@/components/auth/SignUpForm";
import ThemeTogglerTwo from "@/components/common/ThemeTogglerTwo";
import { ThemeProvider } from "@/context/ThemeContext";
import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create account | Phoenix",
  description: "Create your inventory management account",
};

export default function SignUp() {
  return (
    <div className="relative z-1 bg-white p-6 dark:bg-gray-950 sm:p-0">
      <ThemeProvider>
        <div className="relative flex h-screen w-full flex-col justify-center lg:flex-row dark:bg-gray-950 sm:p-0">
          <SignUpForm />
          <div className="hidden h-full w-full items-center bg-brand-900 lg:grid lg:w-1/2">
            <div className="relative z-1 mx-auto max-w-sm px-10">
              <Link href="/" className="block">
                <div className="text-[26px] leading-none font-extrabold tracking-tight text-white">
                  PHOEN<span className="text-orange-400">IX</span>
                </div>
                <div className="label-cap mt-2 !text-brand-300">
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

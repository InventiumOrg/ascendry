"use client";

import { useSidebar } from "@/context/SidebarContext";
import AppHeader from "@/layout/AppHeader";
import AppSidebar from "@/layout/AppSidebar";
import Backdrop from "@/layout/Backdrop";
import { useAuth, useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import LoadingSpinner from "@/components/common/LoadingSpinner";
import React, { useEffect } from "react";

/**
 * The signed-in chrome: sidebar, header, content well.
 *
 * A Client Component because the sidebar and the Clerk session gate are both
 * client state. It is wrapped by `layout.tsx`, which is a Server Component
 * and resolves the currency and the rate before this renders.
 */
export default function AdminShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isSignedIn, isLoaded } = useAuth();
  // const { user } = useUser();
  const t = useTranslations("admin.chrome");
  const router = useRouter();
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();

  // Redirect to sign-in if not authenticated
  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      router.push('/sign-in');
    }
  }, [isLoaded, isSignedIn, router]);

  // Show loading state while checking authentication
  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-gray-950">
        <LoadingSpinner message={t("loading")} />
      </div>
    );
  }

  // Show sign-in prompt if not authenticated
  if (!isSignedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-6 dark:bg-gray-950">
        <div className="max-w-sm text-center">
          <h2 className="mb-3 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {t("signInTitle")}
          </h2>
          <p className="mb-6 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
            {t("signInNote")}
          </p>
          <button
            onClick={() => router.push('/sign-in')}
            className="rounded-md bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white shadow-theme-sm transition-colors hover:bg-brand-600"
          >
            {t("signInAction")}
          </button>
        </div>
      </div>
    );
  }

  // Dynamic class for main content margin based on sidebar state
  const mainContentMargin = isMobileOpen
    ? "ml-0"
    : isExpanded || isHovered
    ? "lg:ml-[272px]"
    : "lg:ml-[84px]";

  return (
    <div className="min-h-screen xl:flex">
      {/* Development Tools */}
      
      {/* Sidebar and Backdrop */}
      <AppSidebar />
      <Backdrop />
      {/* Main Content Area */}
      <div
        className={`min-w-0 flex-1 transition-all duration-300 ease-in-out ${mainContentMargin}`}
      >
        {/* Header */}
        <AppHeader />
        {/* Page Content */}
        <div className="mx-auto max-w-(--breakpoint-2xl) p-4 md:p-6">{children}</div>
      </div>
    </div>
  );
}

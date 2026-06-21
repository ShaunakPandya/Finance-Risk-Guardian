"use client";

import Link from "next/link";
import { UserButton, SignInButton, useUser } from "@clerk/nextjs";
import { usePathname } from "next/navigation";

export default function Navigation() {
  const { isSignedIn } = useUser();
  const pathname = usePathname();

  return (
    <nav className="border-b border-white/10 bg-white/5 dark:bg-slate-900/40 backdrop-blur-md">
      <div className="mx-auto max-w-6xl px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <div className="flex items-center">
            <Link
              href="/"
              className="text-xl font-semibold text-gray-900 dark:text-white transition-colors hover:text-gray-700 dark:hover:text-gray-200"
            >
              Finance Risk Guardian
            </Link>
          </div>
          <div className="flex items-center gap-6">
            {isSignedIn ? (
              <>
                <Link
                  href="/dashboard"
                  className={`text-[15px] font-medium transition-colors ${
                    pathname === "/dashboard"
                      ? "text-blue-600 dark:text-blue-400"
                      : "text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
                  }`}
                >
                  Dashboard
                </Link>
                <Link
                  href="/upload"
                  className={`text-[15px] font-medium transition-colors ${
                    pathname === "/upload"
                      ? "text-blue-600 dark:text-blue-400"
                      : "text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
                  }`}
                >
                  Upload
                </Link>
                <Link
                  href="/profile"
                  className={`text-[15px] font-medium transition-colors ${
                    pathname === "/profile"
                      ? "text-blue-600 dark:text-blue-400"
                      : "text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
                  }`}
                >
                  Profile
                </Link>
                <UserButton afterSignOutUrl="/" />
              </>
            ) : (
              <SignInButton mode="modal">
                <button className="rounded-xl bg-blue-600 px-5 py-2.5 text-[15px] font-medium text-white shadow-lg shadow-blue-500/20 transition-all hover:bg-blue-500 hover:shadow-xl hover:shadow-blue-500/30">
                  Sign In
                </button>
              </SignInButton>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}


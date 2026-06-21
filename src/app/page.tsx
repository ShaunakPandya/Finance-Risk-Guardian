import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center">
      <main className="mx-auto max-w-5xl px-6 py-24 text-center sm:px-8">
        {/* Hero Section - Confident, not oversized */}
        <h1 className="text-5xl sm:text-6xl font-bold tracking-tight text-gray-900 dark:text-white mb-6 leading-tight">
          Start building
          <br />
          <span className="bg-gradient-to-r from-blue-500 via-cyan-400 to-blue-400 bg-clip-text text-transparent">
            financial confidence
          </span>
        </h1>
        
        <p className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-gray-600 dark:text-gray-300">
          Your personal finance risk prediction tool. Upload your transaction CSV files,
          and we'll analyze your cash flow and predict your risk of overdraft for the next
          7-30 days. Get AI-powered insights and recommendations to stay financially secure.
        </p>
        
        <div className="mt-12 flex items-center justify-center gap-6">
          <Link
            href="/sign-up"
            className="rounded-xl bg-blue-600 px-6 py-3 text-base font-semibold text-white shadow-lg shadow-blue-500/20 transition-all hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Get Started
          </Link>
          <Link
            href="/sign-in"
            className="rounded-xl frosted-glass px-6 py-3 text-base font-semibold text-gray-900 dark:text-white transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Sign In →
          </Link>
        </div>
        
        {/* Feature Cards - Supporting, quieter */}
        <div className="mt-24 grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div className="rounded-2xl frosted-glass p-6 transition-all duration-200 hover:shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
              Upload Transactions
            </h3>
            <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              Simply upload your CSV file with transaction history
            </p>
          </div>
          <div className="rounded-2xl frosted-glass p-6 transition-all duration-200 hover:shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
              Risk Analysis
            </h3>
            <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              Get cash flow forecasts and overdraft risk predictions
            </p>
          </div>
          <div className="rounded-2xl frosted-glass p-6 transition-all duration-200 hover:shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
              AI Insights
            </h3>
            <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              Receive personalized recommendations and explanations
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

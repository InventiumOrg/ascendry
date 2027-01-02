import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  /* Vercel builds its own output; `standalone` was for the Docker image. */
  transpilePackages: ['@clerk/nextjs'],
  serverExternalPackages: [
    '@opentelemetry/sdk-node',
    '@opentelemetry/sdk-logs',
    '@opentelemetry/auto-instrumentations-node',
    '@opentelemetry/exporter-trace-otlp-http',
    '@opentelemetry/exporter-logs-otlp-http',
    '@opentelemetry/instrumentation-http',
  ],
  typescript: {
    // The data layer lives in this repo now, so a type error is a real defect
    // and must fail the build rather than ship silently.
    ignoreBuildErrors: false,
  },
  eslint: {
    // Lint findings are not worth failing a deploy over yet; types are.
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'img.clerk.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.svg$/,
      // An SVG imported by a component becomes a React component. An SVG that
      // *is* metadata — `src/app/icon.svg`, and anything else Next picks up
      // from the app directory — has to stay a file, because Next reads its
      // size and serves it. Next marks those imports with
      // `?__next_metadata__`, so the two cases are told apart by the query
      // rather than by a path this rule would have to keep in step with.
      resourceQuery: { not: [/__next_metadata__/] },
      use: ["@svgr/webpack"],
    });
    return config;
  },
};

export default withNextIntl(nextConfig);

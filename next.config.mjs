/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  // better-sqlite3 é um módulo nativo: não deve ser empacotado pelo bundler.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;

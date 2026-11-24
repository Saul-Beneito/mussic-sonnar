-- CreateEnum
CREATE TYPE "taste_source" AS ENUM ('MANUAL', 'LASTFM', 'SPOTIFY', 'LIST');

-- AlterTable
ALTER TABLE "tastes" ADD COLUMN     "source" "taste_source" NOT NULL DEFAULT 'MANUAL';

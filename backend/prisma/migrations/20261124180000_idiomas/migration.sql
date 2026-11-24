-- AlterTable
ALTER TABLE "users" ADD COLUMN     "languages" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "artist_languages" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "main" TEXT,
    "others" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "artist_languages_pkey" PRIMARY KEY ("key")
);

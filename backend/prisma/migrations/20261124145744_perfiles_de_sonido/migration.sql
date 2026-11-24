-- CreateTable
CREATE TABLE "artist_sounds" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "energy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "valence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "danceability" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "acousticness" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "instrumentalness" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tempo" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tracks" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "artist_sounds_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "api_cache" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_cache_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "shown_recommendations" (
    "user_id" UUID NOT NULL,
    "artist_key" TEXT NOT NULL,
    "first_shown_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_shown_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shown_recommendations_pkey" PRIMARY KEY ("user_id","artist_key")
);

-- CreateIndex
CREATE INDEX "api_cache_expires_at_idx" ON "api_cache"("expires_at");

-- AddForeignKey
ALTER TABLE "shown_recommendations" ADD CONSTRAINT "shown_recommendations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "dislikes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "favorite_kind" NOT NULL,
    "name" TEXT NOT NULL,
    "artist_name" TEXT,
    "key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dislikes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "dislikes_user_id_kind_key_key" ON "dislikes"("user_id", "kind", "key");

-- AddForeignKey
ALTER TABLE "dislikes" ADD CONSTRAINT "dislikes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

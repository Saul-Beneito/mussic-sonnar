-- Foto de perfil: un artista (su foto) o un álbum (su portada) que elige el usuario
ALTER TABLE "users" ADD COLUMN "avatar" JSONB;

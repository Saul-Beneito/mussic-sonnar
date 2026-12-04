import { BadRequestException, StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Valida cuerpos, parámetros y query con los esquemas de Zod de cada ruta
  // y devuelve el primer error como un mensaje legible para mostrarlo tal cual en la web.
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) => new BadRequestException(issues[0]?.message ?? 'Datos no válidos'),
    }),
  );
  // Solo el frontend puede llamar a la API desde el navegador.
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    credentials: true,
  });
  // En local manda API_PORT (del .env: otras herramientas ponen PORT para la web); en Google Cloud Run, PORT
  await app.listen(process.env.API_PORT ?? process.env.PORT ?? 4000);
}
await bootstrap();

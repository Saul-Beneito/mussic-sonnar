// Corte automático: para que la tarjeta no pague nada.
//
// Un presupuesto de Google Cloud manda aquí, varias veces al día, cuánto se ha gastado este mes SIN contar
// lo que cubren los créditos (costAmount). Si pasa de LIMITE (0 € por defecto), se le quita la facturación
// al proyecto: Google para la web, la API y la base de datos, y no se cobra nada más. Para volver a
// encenderlo, se vuelve a unir el proyecto a la cuenta de facturación (ver docs/desplegar-google-cloud.md).
//
// Variables: PROYECTO (ID del proyecto), LIMITE (euros, por defecto 0) y SIMULAR=true para probar sin cortar.

const functions = require('@google-cloud/functions-framework');

const PROYECTO = process.env.PROYECTO;
const LIMITE = Number(process.env.LIMITE ?? 0);
const SIMULAR = process.env.SIMULAR === 'true';
const PERMISO = 'resourcemanager.projects.deleteBillingAssignment';

async function token() {
  const res = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
    headers: { 'Metadata-Flavor': 'Google' },
  });
  if (!res.ok) throw new Error(`Sin token: ${res.status}`);
  return (await res.json()).access_token;
}

async function google(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

functions.cloudEvent('cortar', async (event) => {
  const aviso = JSON.parse(Buffer.from(event.data?.message?.data ?? '', 'base64').toString() || '{}');
  const gasto = Number(aviso.costAmount ?? 0);
  const moneda = aviso.currencyCode ?? '';
  console.log(`Gasto no cubierto por créditos: ${gasto} ${moneda} (límite ${LIMITE}). Presupuesto: ${aviso.budgetDisplayName ?? '?'}`);
  if (!PROYECTO) throw new Error('Falta la variable PROYECTO');
  if (!(gasto > LIMITE)) return;

  if (SIMULAR) {
    // Comprueba que tendría permiso para cortar, sin cortar nada
    const { permissions = [] } = await google(`https://cloudresourcemanager.googleapis.com/v1/projects/${PROYECTO}:testIamPermissions`, 'POST', { permissions: [PERMISO] });
    console.log(`SIMULACIÓN: se cortaría la facturación de ${PROYECTO}. ¿Tiene permiso? ${permissions.includes(PERMISO) ? 'sí' : 'NO'}`);
    return;
  }

  const info = await google(`https://cloudbilling.googleapis.com/v1/projects/${PROYECTO}/billingInfo`, 'GET');
  if (!info.billingEnabled) {
    console.log(`La facturación de ${PROYECTO} ya estaba quitada.`);
    return;
  }
  await google(`https://cloudbilling.googleapis.com/v1/projects/${PROYECTO}/billingInfo`, 'PUT', { billingAccountName: '' });
  console.log(`CORTADO: quitada la facturación de ${PROYECTO} para que no se cobre a la tarjeta.`);
});

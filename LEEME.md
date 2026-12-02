# DGP · Desarrollos González Pinto

Una sola app para Android, **DGP**, que usan todos. Cada persona entra una vez con su correo y contraseña. El dueño (carlos@mas.cr) decide en **Usuarios** a qué entra cada quien:

| Acceso | Qué ve |
|---|---|
| **Motherboard** | Todo: ingresos, gastos y ganancia por negocio, salarios por quincena, informe del mes, reportes, pendientes y todo lo que anotan los demás. |
| **Finca** | Libreta de Finca: animales, leche, bodega, cultivos, notas, recordatorios, reportes y fotos. Sin plata ni salarios. |
| **Tuche** | Libreta de Tuche: facturas y gastos, con foto. Sin salarios. |
| **Parqueo** | Parqueo San José: entradas, salidas y clientes mensuales. |
| **Vinos** | Bodega de Vinos: bodega, oficina, ventas, cobros, gastos, caja y conteos. La cuenta de la bodega abre directo aquí y William, Johan e Irma entran con su PIN. El dueño entra sin PIN desde el Motherboard. |

- Todo lo que se anota en Finca, Tuche, Parqueo y Vinos le llega al Motherboard al momento (aviso arriba + "Todo lo que anotaron").
- Todas las pantallas tienen **Resumen del día** para copiar y pegar en WhatsApp.
- Solo el dueño ve y cambia **Usuarios**.

## Armar la app
GitHub la arma solo (pestaña **Actions**) cada vez que se sube un cambio. Sale un archivo **DGP.apk**.

## Firebase
- `www/config.js`: datos del proyecto de Firebase y el correo del dueño.
- `firestore.rules`: copiarlas en Firebase → Firestore Database → Reglas → Publicar, cada vez que cambien.

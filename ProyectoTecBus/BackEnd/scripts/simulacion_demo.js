// BackEnd/scripts/simulacion_demo.js
require("dotenv").config({ path: "../.env" });
const mongoose = require("mongoose");
const io = require("socket.io-client");
const Ruta = require("../models/Ruta");

// ================= CONFIGURACIÓN STAND =================
const SOCKET_URL = "http://localhost:5000";
const TICK_RATE = 300; // Velocidad (más bajo = más rápido)

// IDs DEMO
const ID_CAMION = "6937ad9f0ecb1b1297c89e23"; 
const ID_ESTUDIANTE = "691e219afde9c1b721c6f4c3"; 

// IDs Rutas
const ID_RUTA_1 = "69250b1419e3a2b85600b669"; // Rochin -> Tec
const ID_RUTA_2 = "691f582b02e69c1b396ef17a"; // Tec -> Brecha
// =======================================================

const socket = io(SOCKET_URL);

async function iniciarSimulacion() {
  console.log("🎬 --- INICIANDO DEMO STAND (CICLO INFINITO) ---");
  await mongoose.connect(process.env.MONGO_URI);
  
  try {
    const r1 = await Ruta.findById(ID_RUTA_1);
    const r2 = await Ruta.findById(ID_RUTA_2);

    if (!r1 || !r2) throw new Error("❌ Rutas no encontradas.");

    const puntosR1 = extraerPuntos(r1);
    const puntosR2 = extraerPuntos(r2);

    console.log("🚀 Simulación Corriendo...");

    while (true) { // CICLO INFINITO
        
        // --- 1. RUTA ROCHIN-TEC (EN RUTA) ---
        console.log("\n🚍 [1/4] Rochin -> Tec (En Ruta)");
        await recorrerRuta(puntosR1, "En Ruta", ID_RUTA_1); // Manda nombre Ruta 1

        // --- 2. LLEGADA AL TEC (ABORDANDO + CAMBIO DE NOMBRE) ---
        console.log("🔔 [2/4] Llegada TEC. Estado: Abordando | Ruta: Tec-La Brecha");
        
        // Notificación Predictiva
        socket.emit("triggerSmartAlert", {
            userId: ID_ESTUDIANTE,
            mensaje: "🚍 ¡El camión llegó al TEC! Ruta Tec-La Brecha abordando ahora.",
            rutaId: ID_RUTA_1
        });

        // TRUCO: Enviamos estado "Abordando" PERO con el ID de la RUTA 2
        // Así el chofer ve: "Abordando..." y abajo "Tec-La Brecha"
        const ultimoPuntoR1 = puntosR1[puntosR1.length - 1];
        
        for(let k=0; k<35; k++) { // Unos 7 segundos de espera
            enviarActualizacion(ultimoPuntoR1, "Abordando", ID_RUTA_2, 0); 
            await esperar(200);
        }

        // --- 3. RUTA TEC-LA BRECHA (EN RUTA) ---
        console.log("\n🚍 [3/4] Tec -> La Brecha (En Ruta)");
        await recorrerRuta(puntosR2, "En Ruta", ID_RUTA_2);

        // --- 4. FIN DE JORNADA ---
        console.log("🛑 [4/4] Jornada Finalizada");
        const ultimoPuntoR2 = puntosR2[puntosR2.length - 1];

        for(let k=0; k<30; k++) { 
            enviarActualizacion(ultimoPuntoR2, "Jornada Finalizada", ID_RUTA_2, 0);
            await esperar(200);
        }
        
        console.log("🔄 Reiniciando ciclo...");
    }

  } catch (error) {
    console.error("❌ Error:", error);
    process.exit(1);
  }
}

// --- FUNCIONES ---
async function recorrerRuta(puntos, estado, rutaId) {
    return new Promise(resolve => {
        let i = 0;
        const intervalo = setInterval(() => {
            if (i >= puntos.length) {
                clearInterval(intervalo);
                resolve();
                return;
            }
            const vel = Math.floor(Math.random() * (60 - 30) + 30);
            enviarActualizacion(puntos[i], estado, rutaId, vel);
            i++;
        }, TICK_RATE);
    });
}

function enviarActualizacion(punto, estado, rutaId, velocidad) {
    socket.emit("driverLocationUpdate", {
        demoMode: true,
        camionId: ID_CAMION,
        location: punto,
        heading: 0,
        estado: estado, 
        velocidad: velocidad,
        rutaId: rutaId // Esto cambia el texto en el frontend
    });
}

function extraerPuntos(rutaDoc) {
    return rutaDoc.paradas
        .filter(p => p.ubicacion && p.ubicacion.coordinates)
        .map(p => ({ lat: p.ubicacion.coordinates[1], lng: p.ubicacion.coordinates[0] }));
}

function esperar(ms) { return new Promise(r => setTimeout(r, ms)); }

iniciarSimulacion();
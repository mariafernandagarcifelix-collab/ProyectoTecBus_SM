// BackEnd/scripts/simulacion_demo.js
require("dotenv").config({ path: "../.env" });
const mongoose = require("mongoose");
const io = require("socket.io-client");
const Ruta = require("../models/Ruta");

// ================= CONFIGURACIÓN DEMO =================
const SOCKET_URL = "http://localhost:5000";
// Velocidad: Cuanto más bajo, más rápido se mueve. 
// 600ms es un buen ritmo para ver el movimiento fluido en mapa.
const TICK_RATE = 600; 

// ⚠️ IDs REALES (CAMBIAR ESTOS)
const ID_CAMION = "6753d08f9f1b2c4e5d8b4567";
const ID_RUTA_1 = "6753d10a9f1b2c4e5d8b4599"; // Rochin -> Tec
const ID_RUTA_2 = "6753d1209f1b2c4e5d8b4600"; // Tec -> Brecha

// ⚠️ ID DEL ESTUDIANTE QUE RECIBIRÁ LA ALERTA
const ID_ESTUDIANTE_MARIA = "6753d58...PON_TU_ID_AQUI..."; 
// ======================================================

const socket = io(SOCKET_URL);

async function iniciarSimulacion() {
  console.log("🎬 --- INICIANDO DEMOSTRACIÓN TECBUS ---");
  await mongoose.connect(process.env.MONGO_URI);
  console.log("✅ BD Conectada. Cargando rutas...");

  try {
    const r1 = await Ruta.findById(ID_RUTA_1);
    const r2 = await Ruta.findById(ID_RUTA_2);
    if (!r1 || !r2) throw new Error("Rutas no encontradas");

    const puntosR1 = extraerPuntos(r1);
    const puntosR2 = extraerPuntos(r2);

    // ==========================================
    // FASE 1: VIAJE DE IDA (Rochin -> Tec)
    // ==========================================
    console.log("\n🚍 FASE 1: Iniciando Ruta 'Rochin-Tec' [En Servicio]");
    // Al pasar el ID_RUTA_1, el servidor actualizará la BD y el nombre de la ruta
    await recorrerRuta(puntosR1, "En Servicio", ID_RUTA_1);

    // ==========================================
    // FASE 2: LLEGADA AL TEC (Abordando)
    // ==========================================
    console.log("\n🛑 FASE 2: Llegada al TEC. Estado: [Abordando] (10s)");
    
    // 1. Cambiar estado en BD a Abordando
    const ultimoPuntoR1 = puntosR1[puntosR1.length - 1];
    enviarActualizacion(ultimoPuntoR1, "Abordando", ID_RUTA_1, 0);

    // 2. ⚡ DISPARAR ALERTA PREDICTIVA A MARIA ⚡
    console.log("📨 Enviando Notificación Inteligente a Estudiante...");
    socket.emit("triggerSmartAlert", {
        userId: ID_ESTUDIANTE_MARIA,
        mensaje: "Hola Maria, tu camión 'Ruta Rochin-Tec' ha llegado al destino. ¡Prepárate para abordar! 🚍",
        rutaId: ID_RUTA_1
    });

    // 3. Esperar 10 segundos detenido
    await esperar(10000); 


    // ==========================================
    // FASE 3: VIAJE DE VUELTA (Tec -> Brecha)
    // ==========================================
    console.log("\n🚍 FASE 3: Iniciando Ruta 'Tec-La Brecha' [En Servicio]");
    await recorrerRuta(puntosR2, "En Servicio", ID_RUTA_2);

    // ==========================================
    // FASE 4: FIN DE JORNADA
    // ==========================================
    console.log("\n🏁 FASE 4: Fin de trayecto. Estado: [Fuera de Servicio]");
    const ultimoPuntoR2 = puntosR2[puntosR2.length - 1];
    
    enviarActualizacion(ultimoPuntoR2, "Fuera de Servicio", ID_RUTA_2, 0);
    
    console.log("\n✅ DEMOSTRACIÓN FINALIZADA.");
    process.exit(0);

  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

// --- FUNCIONES DEL MOTOR ---

async function recorrerRuta(puntos, estado, rutaId) {
    return new Promise(resolve => {
        let i = 0;
        // Ajustamos el paso para que dure aprox 50 segundos
        // Si hay muchos puntos, saltamos algunos; si hay pocos, vamos uno por uno.
        // Objetivo: 50s total. TICK_RATE = 600ms. Pasos = 50000 / 600 ≈ 83 pasos.
        const paso = Math.ceil(puntos.length / 83) || 1; 

        const intervalo = setInterval(() => {
            if (i >= puntos.length) {
                clearInterval(intervalo);
                resolve();
                return;
            }
            
            const p = puntos[i];
            // Velocidad variable para realismo (20 - 50 km/h)
            const vel = Math.floor(Math.random() * (50 - 20) + 20);
            
            enviarActualizacion(p, estado, rutaId, vel);
            
            i += paso; // Avanzamos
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
        rutaId: rutaId // ESTO ACTUALIZARÁ LA BD REAL
    });
}

function extraerPuntos(rutaDoc) {
    return rutaDoc.paradas
        .filter(p => p.ubicacion && p.ubicacion.coordinates)
        .map(p => ({
            lat: p.ubicacion.coordinates[1],
            lng: p.ubicacion.coordinates[0]
        }));
}

function esperar(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

iniciarSimulacion();
// backend/server.js

require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");

// Importamos los Modelos
const Camion = require("./models/Camion");
const Notificacion = require("./models/Notificacion");

// Importamos las rutas
const authRoutes = require("./routes/auth");
const camionRoutes = require("./routes/camiones");
const rutaRoutes = require("./routes/rutas");
const horarioRoutes = require("./routes/horarios");
const userRoutes = require("./routes/users");
const notificacionRoutes = require("./routes/notificaciones");
const historialRoutes = require("./routes/historial");
const { startAnalyticsJobs } = require("./analytics/cronJobs");

// 2. Inicializar la aplicación
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // Permite conexiones desde cualquier IP (importante para el celular)
    methods: ["GET", "POST"],
  },
});

// Compartir io con las rutas
app.set("io", io);

const PORT = process.env.PORT || 5000;

// 3. Middlewares
app.use(cors());
app.use(express.json());

// 4. Conectar a la Base de Datos
const MONGO_URI = process.env.MONGO_URI;

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log("✅ Conectado a MongoDB Atlas");
    startAnalyticsJobs();
  })
  .catch((err) => {
    console.error("❌ Error al conectar a MongoDB:", err.message);
  });

// 5. Rutas
app.get("/", (req, res) => res.send("¡Servidor TecBus Activo!"));
app.use("/api/auth", authRoutes);
app.use("/api/camiones", camionRoutes);
app.use("/api/rutas", rutaRoutes);
app.use("/api/horarios", horarioRoutes);
app.use("/api/users", userRoutes);
app.use("/api/notificaciones", notificacionRoutes);
app.use('/api/historial', historialRoutes);

// 6. LÓGICA DE SOCKET.IO (TIEMPO REAL)
io.on("connection", (socket) => {
  console.log(`🔌 Nuevo cliente conectado: ${socket.id}`);

  // --- A. Actualización de Ubicación (Conductor/Simulación -> BD -> Mapa) ---
  socket.on("driverLocationUpdate", async (data) => {
    

    try {
      
      let idParaActualizar = null;

      // 1. Identificar Camión
      if (mongoose.Types.ObjectId.isValid(data.camionId)) {
        idParaActualizar = data.camionId;
      } else {
        const c = await Camion.findOne({ numeroUnidad: data.camionId });
        if (c) idParaActualizar = c._id;
      }

      if (idParaActualizar) {
        // 2. Preparar objeto de actualización real
        const updateFields = {
            ubicacionActual: {
              type: "Point",
              coordinates: [data.location.lng, data.location.lat], // GeoJSON: [lng, lat]
            },
            ultimaActualizacion: Date.now(),
            estado: data.estado || "En Servicio", // Estado dinámico real
            velocidad: data.velocidad || 0
        };

        // Si la simulación dicta un cambio de ruta, lo aplicamos a la BD
        if (data.rutaId && mongoose.Types.ObjectId.isValid(data.rutaId)) {
            updateFields.rutaAsignada = data.rutaId;
        }

        // 3. GUARDAR EN BASE DE DATOS (La fuente de la verdad)
        const camionActualizado = await Camion.findByIdAndUpdate(
            idParaActualizar, 
            updateFields, 
            { new: true } // Nos devuelve el documento YA actualizado
        ).populate('rutaAsignada'); // Traemos el nombre de la ruta para enviarlo al frontend

        // 4. EMITIR A TODOS LOS CLIENTES (Estudiantes, Admin, Conductor)
        if (camionActualizado) {
            io.emit("locationUpdate", {
                camionId: camionActualizado._id,
                numeroUnidad: camionActualizado.numeroUnidad,
                location: { 
                    lat: camionActualizado.ubicacionActual.coordinates[1], // Leaflet usa [lat, lng]
                    lng: camionActualizado.ubicacionActual.coordinates[0] 
                },
                heading: data.heading || 0,
                estado: camionActualizado.estado,
                velocidad: camionActualizado.velocidad,
                // Enviamos el nombre REAL que está ahora en la BD
                rutaNombre: camionActualizado.rutaAsignada ? camionActualizado.rutaAsignada.nombre : "Sin Ruta"
            });
            
            // Log para control
            if(data.demoMode) {
               process.stdout.write(`\r💾 BD Actualizada: ${camionActualizado.estado} | ${camionActualizado.velocidad}km/h`);
            }
        }
      }
    } catch (error) {
      console.error("❌ Error actualizando ubicación:", error.message);
    }
  });
  // --- B. Reporte de Incidente (Conductor -> Admin) ---
  // ESTA ES LA PARTE CRÍTICA QUE CORREGIMOS
  socket.on("incidentReport", async (data) => {
    console.log("🔍 [DEBUG] Procesando incidente:", data);

    try {
      let camionEncontrado = null;
      let idParaGuardar = null;
      let nombreParaMostrar = data.camionId; // Por defecto usamos lo que manden

      // PASO 1: Intentar identificar el camión
      if (mongoose.Types.ObjectId.isValid(data.camionId)) {
        // Si nos mandaron un ID de Mongo, buscamos por ID
        camionEncontrado = await Camion.findById(data.camionId);
      } else {
        // Si nos mandaron texto (ej: "TEC-01"), buscamos por número o placa
        camionEncontrado = await Camion.findOne({ 
            $or: [{ numeroUnidad: data.camionId }, { placa: data.camionId }] 
        });
      }

      // PASO 2: Preparar datos según lo encontrado
      if (camionEncontrado) {
          console.log("✅ [DEBUG] Camión identificado:", camionEncontrado.numeroUnidad);
          idParaGuardar = camionEncontrado._id; // El ID hexadecimal para la BD
          nombreParaMostrar = camionEncontrado.numeroUnidad; // El nombre corto para la Alerta
      } else {
          console.warn("⚠️ [DEBUG] Camión no encontrado en BD. Se guardará sin vínculo.");
          // No asignamos idParaGuardar para evitar el CastError
      }

      // PASO 3: Guardar en Base de Datos
      await Notificacion.create({
        tipo: "incidente",
        titulo: `Incidente: ${data.tipo}`,
        mensaje: data.detalles || "Sin detalles adicionales",
        prioridad: "alta",
        camionId: idParaGuardar, // Puede ser el ID o null (nunca un string inválido)
        fecha: new Date()
      });
      console.log("💾 [DEBUG] Notificación guardada en MongoDB");

      // PASO 4: Emitir Alerta al Admin (Inmediata)
      io.emit("newIncidentAlert", {
        tipo: data.tipo,
        detalles: data.detalles,
        camionId: nombreParaMostrar, // Aquí mandamos el texto legible (ej: "TEC-01")
        hora: new Date()
      });
      console.log("📡 [DEBUG] Alerta emitida a los administradores");

    } catch (error) {
      console.error("❌ [ERROR CRÍTICO] Fallo al procesar incidente:", error);
    }
  });

  socket.on("studentAtStop", (data) => {
    console.log("📍 Estudiante esperando:", data);
    
    // IMPORTANTE: Usar io.emit para que le llegue a TODOS (Conductores, Admins y el mismo estudiante)
    // O socket.broadcast.emit para que le llegue a todos MENOS al que lo envió.
      io.emit("studentWaiting", {
          userId: data.userId,
          rutaId: data.rutaId,
          location: data.location,
          timestamp: new Date()
      });
  });

  socket.on("disconnect", () => {
    // console.log(`🔌 Desconectado: ${socket.id}`);
  });

  socket.on("triggerSmartAlert", (data) => {
      console.log("⚡ Disparando Alerta Predictiva Manual");
      io.emit("smartAlert", data);
  });
});



// 7. Arrancar servidor
server.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
});
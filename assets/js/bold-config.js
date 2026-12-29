/**
 * Configuración Central de Pasarela de Pagos BOLD
 * Catalina Arango — Trascendamos Juntos
 * 
 * Basado en la integración oficial de Bold Colombia (developers.bold.co)
 * y el conector certificado github:diegosarmiento11/bold-payments.
 */

window.BOLD_CONFIG = {
  // Las llaves y credenciales se gestionan de forma segura en el servidor backend (Netlify Functions)
  apiKey: "",
  
  // URL de redirección cuando el usuario completa la transacción
  redirectionUrl: window.location.origin + "/pago-confirmado",

  // Moneda por defecto: COP (Pesos Colombianos) o USD
  defaultCurrency: "COP",

  // Datos de contacto de respaldo
  whatsappNumber: "573143385095",
  contactEmail: "trascedamosjuntos89@gmail.com",

  // Generador centralizado de enlaces y mensajes formales para WhatsApp (+57 314 338 5095)
  getWhatsAppUrl: function (productId, customerName) {
    const phone = this.whatsappNumber || "573143385095";
    const product = this.products ? this.products[productId] : null;

    let serviceTitle = "una mentoría / proceso de sanación";
    let priceText = "";

    if (product) {
      serviceTitle = product.name;
      const copStr = product.priceCOP ? '$' + Number(product.priceCOP).toLocaleString('es-CO') + ' COP' : '';
      const usdStr = product.priceUSD ? '$' + product.priceUSD + ' USD' : '';
      priceText = (usdStr && copStr) ? ` (${usdStr} / ${copStr})` : (usdStr ? ` (${usdStr})` : '');
    } else if (typeof productId === 'string' && productId) {
      serviceTitle = productId;
    }

    const greeting = customerName
      ? `Hola Cata, un cordial saludo. Mi nombre es ${customerName}.`
      : `Hola Cata, un cordial saludo.`;

    const message = `${greeting}\n\nEstoy interesado/a en coordinar el pago de: *${serviceTitle}*${priceText}.\n\n¿Me podrías indicar los medios de pago disponibles y los pasos a seguir para agendar mi espacio?\n\nMuchas gracias.`;

    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  },

  // Catálogo oficial de Mentorías, Programas y Membresías de Cata Arango
  products: {
    "regreso-a-ti": {
      id: "regreso-a-ti",
      name: "Regreso a Ti — Mentoría Individual (60 min)",
      shortName: "Regreso a Ti",
      category: "Mentoría 1 a 1",
      priceUSD: 88,
      priceCOP: 360000,
      duration: "1 sesión de 60 minutos (1 hora)",
      badge: "Nivel Inicial",
      description: "Identificación del bloqueo emocional raíz, reconexión con tu cuerpo, ejercicio de escritura terapéutico y audio guiado de 5 a 7 min."
    },
    "proceso-despertar": {
      id: "proceso-despertar",
      name: "Proceso Despertar — 3 Sesiones / 3 Semanas",
      shortName: "Proceso Despertar",
      category: "Inmersión 3 Semanas",
      priceUSD: 222,
      priceCOP: 900000,
      duration: "3 sesiones de 70 minutos c/u",
      badge: "Inmersión Recomendada",
      description: "Mapeo y desprogramación del bloqueo raíz primario, sanación de la herida del niño interior, acompañamiento cercano y sesiones grabadas y guardadas en tu bitácora."
    },
    "renacer-interno": {
      id: "renacer-interno",
      name: "Renacer Interno VIP — 12 Sesiones / 3 Meses",
      shortName: "Renacer Interno VIP",
      category: "Acompañamiento VIP Trimestral",
      priceUSD: 999,
      priceCOP: 4100000,
      duration: "12 sesiones personalizadas de 90 min",
      badge: "Acompañamiento VIP",
      description: "Contenedor holístico VIP de 3 meses. 12 sesiones personalizadas para sanar heridas y traumas ancestrales (Árbol genealógico - linaje femenino y masculino), heridas y traumas individuales y reprogramación de la mente y sistema nervioso, para que recuerdes que eres la grandeza misma."
    },
    "escritura-terapeutica": {
      id: "escritura-terapeutica",
      name: "Escritura Terapéutica & Sanación Consciente",
      shortName: "Escritura Terapéutica",
      category: "Programa de Escritura Mensual",
      priceUSD: 55,
      priceCOP: 225000,
      duration: "Mensual",
      badge: "Programa Mensual",
      description: "Guía de escritura terapéutica según arquetipo, sesión en vivo grupal semanal (30 min) y Quiz identificador de arquetipo mensual."
    },
    "escritura-terapeutica-scanner": {
      id: "escritura-terapeutica-scanner",
      name: "Escritura Terapéutica — Oferta Especial Post-Escáner",
      shortName: "Escritura Terapéutica ($33 USD)",
      category: "Oferta Única Primer Mes",
      priceUSD: 33,
      priceCOP: 135000,
      duration: "Primer mes (1 sola vez por cuenta)",
      badge: "Oferta Post-Escáner",
      description: "Guía de escritura terapéutica según arquetipo, sesión en vivo grupal semanal (30 min) y Quiz identificador de arquetipo. Tarifa única de primer mes ($33 USD); renovación en $55 USD/mes."
    },
    "membresia-memoria": {
      id: "membresia-memoria",
      name: "Membresía Memoria Sagrada (Nivel I)",
      shortName: "Memoria Sagrada",
      category: "Membresía Mensual",
      priceUSD: 17,
      priceCOP: 70000,
      duration: "Mensual Recurrente",
      badge: "Nivel I",
      description: "3 audios al mes progresivos de reprogramación de creencias y memoria intracelular, La Voz Que Habita En Mí - Sanando Mi Diálogo Interno (PDF) y biblioteca con acceso a audios de los meses anteriores."
    },
    "membresia-refugio": {
      id: "membresia-refugio",
      name: "Membresía El Refugio (Nivel II)",
      shortName: "El Refugio",
      category: "Círculos Grupales en Vivo",
      priceUSD: 45,
      priceCOP: 185000,
      duration: "Mensual Recurrente",
      badge: "Nivel II · Recomendado",
      description: "1 sesión grupal Q&A en vivo al mes con Catalina Arango, canal privado de WhatsApp con Cata y 2 audios al mes + grabaciones disponibles."
    },
    "membresia-santuario": {
      id: "membresia-santuario",
      name: "Membresía El Santuario (Nivel III VIP)",
      shortName: "El Santuario",
      category: "Membresía VIP Integral",
      priceUSD: 297,
      priceCOP: 1200000,
      duration: "Mensual Recurrente",
      badge: "Nivel III · VIP",
      description: "2 sesiones en vivo al mes de manera grupal, 1 audio semanal + canal prioritario de WhatsApp y acceso total (Despertar + Memoria Sagrada + El Refugio)."
    }
  }
};

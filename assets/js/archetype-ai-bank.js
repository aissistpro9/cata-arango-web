/**
 * Banco Curado de 120 Guías Terapéuticas de Escritura por Arquetipo (30 x 4)
 * Generación modular UMD (compatible con Node.js CommonJS y Navegador).
 * Arquetipos oficiales: 'nino', 'victima', 'saboteador', 'complaciente'.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ARCHETYPE_AI_BANK = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const ARCHETYPE_THEMES = {
    nino: {
      label: 'Niño Interior Herido',
      coreShadow: 'miedo al abandono, necesidad de rescate externo y culpa inconsciente',
      coreGift: 'presencia lúdica, creatividad pura y auto-maternaje compasivo',
      somaticFocus: 'plexo solar y garganta',
      themes: [
        { slug: 'abandono-temprano', title: 'Sostener al Niño sin Esperar Rescate', axis: 'la herida de abandono emocional' },
        { slug: 'rechazo-primario', title: 'Transformar el Rechazo en Pertenencia Interna', axis: 'el miedo a no ser suficiente' },
        { slug: 'culpa-heredada', title: 'Soltar la Culpa que No Era Tuya', axis: 'cargas emocionales asumidas en la infancia' },
        { slug: 'voz-infantil', title: 'Devolver la Voz a tu Versión de 7 Años', axis: 'lo que callaste para no incomodar' },
        { slug: 'auto-maternaje', title: 'Convertirte en el Refugio que Necesitaste', axis: 'la presencia adulta amorosa' },
        { slug: 'hipervigilancia-afectiva', title: 'Desarmar la Antena del Miedo al Alejamiento', axis: 'el apego ansioso' },
        { slug: 'nino-invisible', title: 'Reconocer al Niño que Aprendió a No Estorbar', axis: 'la invisibilidad aprendida' },
        { slug: 'juego-perdido', title: 'Rescatar la Alegría Sin Exigencia', axis: 'el permiso de disfrutar' },
        { slug: 'limites-con-ternura', title: 'Decir No Sin Sentir Abandono', axis: 'límites afectivos saludables' },
        { slug: 'rabia-reprimida', title: 'Validar el Enojo Sagrado de tu Infancia', axis: 'la ira congelada' },
        { slug: 'necesidad-aprobacion', title: 'Dejar de Mendigar Migajas de Atención', axis: 'la validación externa' },
        { slug: 'soledad-sanada', title: 'Habitar la Soledad Sin Pánico', axis: 'la compañía interna' },
        { slug: 'comparacion-fraterna', title: 'Sanar la Competencia por Amor', axis: 'heridas de comparación' },
        { slug: 'exigencia-precoz', title: 'Soltar el Rol del Niño Adulto Responsable', axis: 'parentalización infantil' },
        { slug: 'tristeza-antigua', title: 'Llanto Consciente y Limpieza del Pecho', axis: 'duelos no llorados' },
        { slug: 'confianza-basica', title: 'Reconstruir la Seguridad de Estar Vivo', axis: 'seguridad en el sistema nervioso' },
        { slug: 'promesa-infantil', title: 'Rescindir el Juramento de Silencio', axis: 'lealtades de silencio' },
        { slug: 'cuerpo-pequeno', title: 'Abrazar la Sensación Física de Fragilidad', axis: 'regulación somática tierna' },
        { slug: 'espontaneidad', title: 'Recuperar la Curiosidad Sin Juicio', axis: 'creatividad liberada' },
        { slug: 'duelo-padre', title: 'Carta de Verdad al Padre Simbólico', axis: 'linaje paterno e infancia' },
        { slug: 'duelo-madre', title: 'Carta de Luz a la Madre Simbólica', axis: 'linaje materno y nutrición' },
        { slug: 'miedo-equivocarse', title: 'Amar tus Errores Como Primeros Pasos', axis: 'perfeccionismo infantil' },
        { slug: 'refugio-nocturno', title: 'Ritual de Calma para la Ansiedad Nocturna', axis: 'calma antes de dormir' },
        { slug: 'regalo-propio', title: 'Darse lo que Nadie Supo Darte', axis: 'nutrición afectiva propia' },
        { slug: 'tierna-firmeza', title: 'El Adulto Que Protege la Puerta', axis: 'autoridad interior amorosa' },
        { slug: 'celos-antiguos', title: 'Desactivar el Miedo a Ser Reemplazado', axis: 'exclusión y celos' },
        { slug: 'risa-libre', title: 'Permitirse Reír Sin Pedir Disculpas', axis: 'expansión vital' },
        { slug: 'casa-interna', title: 'Diseñar tu Hogar Emocional Seguro', axis: 'pertenencia somática' },
        { slug: 'integracion-mensual', title: 'Cierre de Ciclo: Tu Niño en Paz', axis: 'síntesis de soberanía afectiva' },
        { slug: 'nuevo-comienzo-nino', title: 'Pacto de Cuidado Incondicional Contigo', axis: 'alianza de amor propio' }
      ]
    },
    victima: {
      label: 'Víctima / Indefensión',
      coreShadow: 'resignación, espera pasiva de justicia externa y desgaste por queja',
      coreGift: 'soberanía radical, lucidez de límites y responsabilidad creadora',
      somaticFocus: 'espalda baja, caderas y diafragma',
      themes: [
        { slug: 'recuperar-cetro', title: 'Devolver el Poder que Entregaste Afuera', axis: 'responsabilidad radical sin autoculpa' },
        { slug: 'salir-del-triangulo', title: 'Romper el Triángulo Víctima-Salvador-Perseguidor', axis: 'dinámicas vinculares inconscientes' },
        { slug: 'queja-a-peticion', title: 'Transformar la Queja en Petición Clara', axis: 'comunicación soberana' },
        { slug: 'indefension-aprendida', title: 'Detectar Dónde Aprendiste a Rendirte', axis: 'memorias de impotencia' },
        { slug: 'eleccion-oculta', title: 'Nombrar tu Margen Real de Elección Hoy', axis: 'agencia personal' },
        { slug: 'deuda-emocional', title: 'Condonar la Factura Invisible al Pasado', axis: 'espera de reparación externa' },
        { slug: 'historia-repetida', title: 'Cambiar el Guión del Mismo Conflicto', axis: 'repetición de escenas' },
        { slug: 'culpa-vs-responsabilidad', title: 'Distinguir Culpa Paralizante de Poder Creador', axis: 'madurez emocional' },
        { slug: 'micro-decisiones', title: 'Tres Actos Soberanos Antes del Mediodía', axis: 'reentrenamiento de voluntad' },
        { slug: 'limites-al-drenaje', title: 'Cerrar Fugas de Energía con Entornos Tóxicos', axis: 'cuidado de campo energético' },
        { slug: 'justicia-interna', title: 'Dejar de Esperar que el Otro Reconozca tu Dolor', axis: 'validación autónoma' },
        { slug: 'cuerpo-erguido', title: 'Postura de Presencia y Respiración Profunda', axis: 'enraizamiento dorsal' },
        { slug: 'resignacion-disfrazada', title: 'Desenmascarar el "Así Soy Yo" Espiritual', axis: 'falsas aceptaciones' },
        { slug: 'dinero-y-agencia', title: 'Salir de la Escasez como Destino Inevitable', axis: 'soberanía financiera y energética' },
        { slug: 'relaciones-espejo', title: '¿Qué Parte de Mí Tolera Lo Intolerable?', axis: 'autorrespeto en vínculos' },
        { slug: 'lenguaje-potente', title: 'Borrar "No Puedo" y Reescribir "Elijo"', axis: 'neurolingüística consciente' },
        { slug: 'duelo-inocencia', title: 'Aceptar lo Injusto Sin Quedarse a Vivir Allí', axis: 'elaboración del agravio' },
        { slug: 'fuego-digno', title: 'La Rabia Limpia que Marca Territorio', axis: 'energía protectora' },
        { slug: 'esperar-permiso', title: 'Actuar Sin Esperar Autorización Ajena', axis: 'autonomía vital' },
        { slug: 'peso-heredado', title: 'Devolver el Destino Trágico a Tus Ancestros', axis: 'lealtades familiares de sufrimiento' },
        { slug: 'victoria-silenciosa', title: 'Celebrar Avances Sin Minimizarlos', axis: 'autoeficacia consciente' },
        { slug: 'rescate-ajeno', title: 'Soltar la Adicción a Ser Rescatado o Rescatar', axis: 'límites en la ayuda' },
        { slug: 'claridad-hechos', title: 'Separar Hechos Objetivos de Interpretación Dolorosa', axis: 'observación neutral' },
        { slug: 'territorio-propio', title: 'Habitar Tu Tiempo y Agenda con Autoridad', axis: 'gestión soberana del día' },
        { slug: 'perdón-liberador', title: 'Perdonar para Soltar Tus Propias Cadenas', axis: 'alivio emocional' },
        { slug: 'voz-adulta', title: 'Hablar Desde la Calma Que No Necesita Gritar', axis: 'firmeza serena' },
        { slug: 'fin-excusas', title: 'Honestidad Amorosa Ante Mis Postergaciones', axis: 'verdad personal' },
        { slug: 'nueva-narrativa', title: 'Reescribir tu Biografía Desde la Fortaleza', axis: 'reencuadre existencial' },
        { slug: 'cierre-soberano', title: 'Inventario de Poder Recuperado Este Mes', axis: 'síntesis mensual' },
        { slug: 'juramento-adulto', title: 'Pacto de Autoría Sobre Tu Propia Vida', axis: 'anclaje soberano' }
      ]
    },
    saboteador: {
      label: 'Saboteador Interno',
      coreShadow: 'miedo oculto a brillar, procrastinación defensiva y autoexigencia que paraliza',
      coreGift: 'disciplina intuitiva, ejecución serena y confianza estable en el proceso',
      somaticFocus: 'mandíbula, nuca y estómago',
      themes: [
        { slug: 'miedo-al-exito', title: 'Desarmar el Pánico a Ser Visto y Crecer', axis: 'el techo de cristal interno' },
        { slug: 'procrastinacion-protectora', title: 'Escuchar Qué Intenta Evitar tu Procrastinación', axis: 'regulación frente a la exigencia' },
        { slug: 'perfeccionismo-trampa', title: 'Hecho Con Amor Supera a Perfecto Nunca Entregado', axis: 'parálisis por análisis' },
        { slug: 'critico-interior', title: 'Bajar el Volumen de la Voz Juez', axis: 'diálogo interno punitivo' },
        { slug: 'abandono-antes-llegar', title: 'Por Qué Frenas Justo Antes del Logro', axis: 'fidelidad a la escasez o invisibilidad' },
        { slug: 'ruido-mental', title: 'Vaciar la Mente Saturada en Diez Minutos', axis: 'claridad cognitiva' },
        { slug: 'micro-accion-calma', title: 'El Primer Paso de Cinco Minutos Sin Drama', axis: 'inicio amable de proyectos' },
        { slug: 'comparacion-paralizante', title: 'Volver de la Mirada Ajena a tu Propio Ritmo', axis: 'enfoque orgánico' },
        { slug: 'autosabotaje-pareja', title: 'Detectar Cuándo Provocas Distancia Por Miedo', axis: 'defensas en la intimidad' },
        { slug: 'desorden-creativo', title: 'Ordenar tu Espacio para Calmar el Sistema Nervioso', axis: 'arquitectura externa e interna' },
        { slug: 'promesas-rotas', title: 'Reconstruir la Confianza En Tu Propia Palabra', axis: 'integridad cotidiana' },
        { slug: 'sobrecarga-artificial', title: 'Soltar Tareas Urgentes Que Ocultan Lo Esencial', axis: 'falsa productividad' },
        { slug: 'miedo-critica', title: 'Sostener tu Verdad Aunque Haya Desacuerdo', axis: 'valentía expositiva' },
        { slug: 'agotamiento-previo', title: 'Descansar Antes de Que El Cuerpo Te Detenga', axis: 'sostenibilidad energética' },
        { slug: 'lealtad-esfuerzo', title: 'Permitirse Avanzar Sin Sufrimiento Extremo', axis: 'desprogramar el sacrificio' },
        { slug: 'duda-cronica', title: 'Decidir Con El 70% De Certeza y Caminar', axis: 'acción intuitiva' },
        { slug: 'postergar-autocuidado', title: 'No Sabotear el Sueño, El Agua ni el Silencio', axis: 'base biológica del propósito' },
        { slug: 'boicot-financiero', title: 'Mirar las Cuentas Sin Huir ni Gastar Por Ansiedad', axis: 'relación lúcida con el dinero' },
        { slug: 'dispersión', title: 'Elegir Una Sola Prioridad Sagrada Hoy', axis: 'enfoque profundo' },
        { slug: 'culpa-descanso', title: 'Descansar Sin Sentirse Inútil', axis: 'sanar la productividad tóxica' },
        { slug: 'voz-saboteadora', title: 'Ponerle Nombre y Compasión al Saboteador', axis: 'diálogo con la sombra protectora' },
        { slug: 'terminar-lo-empezado', title: 'Ritual de Cierre para Pendientes Abiertos', axis: 'liberación de energía estancada' },
        { slug: 'exposicion-autentica', title: 'Mostrarte Sin Máscara de Infalibilidad', axis: 'presencia genuina' },
        { slug: 'ritmo-sostenible', title: 'Construir Hábitos Que Respeten Tu Ciclo', axis: 'constancia compasiva' },
        { slug: 'miedo-perder-amor', title: 'Crecer Sin Temer Quedarte Solo en la Cima', axis: 'lealtad de pertenencia' },
        { slug: 'pausa-mandibula', title: 'Soltar el Control Físico en Hombros y Mandíbula', axis: 'descarga somática del estrés' },
        { slug: 'celebrar-avance', title: 'Registrar Evidencias de tu Capacidad Real', axis: 'nutrir la confianza' },
        { slug: 'limpiar-ruido-digital', title: 'Desintoxicación de Estímulos Que Dispersan', axis: 'higiene atencional' },
        { slug: 'evaluacion-sabia', title: 'Balance Mensual Sin Castigo Ni Evitación', axis: 'revisión madura' },
        { slug: 'alianza-ejecucion', title: 'Pacto de Presencia Creativa Sostenida', axis: 'compromiso sereno' }
      ]
    },
    complaciente: {
      label: 'Complaciente / Salvador',
      coreShadow: 'autoanulación, decir sí por miedo al conflicto y agotamiento por cargar a otros',
      coreGift: 'compasión con límites claros, amor genuino y presencia sin sacrificio',
      somaticFocus: 'pecho, hombros y corazón',
      themes: [
        { slug: 'decir-no-limpio', title: 'Practicar el No Amoroso Sin Justificaciones Eternas', axis: 'recuperar tu derecho al límite' },
        { slug: 'miedo-desagradar', title: 'Sobrevivir a la Incomodidad de No Gustar a Todos', axis: 'desapego de la aprobación' },
        { slug: 'cargar-mochilas-ajenas', title: 'Devolver Cada Responsabilidad a Su Dueño', axis: 'confianza en la capacidad del otro' },
        { slug: 'sonrisa-de-defensa', title: 'Notar Cuándo Sonríes Mientras Estás Herido', axis: 'autenticidad emocional' },
        { slug: 'dar-desde-vacio', title: 'Llenar Tu Vaso Antes de Servir a Nadie', axis: 'autocuidado prioritario' },
        { slug: 'antena-clima-ajeno', title: 'Dejar de Monitorear el Humor de la Habitación', axis: 'diferenciación energética' },
        { slug: 'sacrificio-familiar', title: 'Romper el Linaje de Quien Se Borra Para Cuidar', axis: 'madre/padre salvador ancestral' },
        { slug: 'pedir-ayuda', title: 'Permitirse Recibir Sin Deuda ni Incomodidad', axis: 'equilibrio dar y recibir' },
        { slug: 'resentimiento-oculto', title: 'Leer el Resentimiento Como Señal de Límite Roto', axis: 'sabiduría de la molestia' },
        { slug: 'verdad-incomoda', title: 'Decir Lo Que Piensas con Suavidad y Firmeza', axis: 'voz auténtica' },
        { slug: 'tiempo-propio', title: 'Bloquear Una Hora Sagrada Intocable Para Ti', axis: 'custodia de tu agenda' },
        { slug: 'rescate-pareja', title: 'Amar Sin Ser el Terapeuta de tu Vínculo', axis: 'reciprocidad adulta' },
        { slug: 'culpa-egoismo', title: 'Desarmar la Mentira de Que Cuidarte Es Egoísmo', axis: 'redefinir el amor propio' },
        { slug: 'urgencias-ajenas', title: 'No Convertir Cada Petición Ajena en Emergencia', axis: 'pausa antes de responder' },
        { slug: 'deseo-propio', title: '¿Qué Quiero Yo Cuando Nadie Mira?', axis: 'reconectar con el deseo genuino' },
        { slug: 'hombros-livianos', title: 'Soltar la Tensión de Cargar el Mundo en la Espalda', axis: 'alivio somático cervical' },
        { slug: 'conflicto-sano', title: 'Atravesar una Diferencia Sin Huir ni Someterte', axis: 'madurez relacional' },
        { slug: 'abandono-propio', title: 'Detectar el Segundo Exacto en Que Te Traicionas', axis: 'micro-elecciones de fidelidad' },
        { slug: 'silencio-sin-arreglar', title: 'Estar Frente al Dolor Ajeno Sin Resolverlo Todo', axis: 'presencia compasiva limpia' },
        { slug: 'amistades-reciprocas', title: 'Evaluar Vínculos Donde Solo Tú Sostienes', axis: 'equidad afectiva' },
        { slug: 'agradecimiento-limpio', title: 'Aceptar Elogios Sin Minimizar Ni Devolver Al Instante', axis: 'recepción consciente' },
        { slug: 'cuerpo-que-avisa', title: 'Leer El Cansancio Antes de Enfermar Por Ceder', axis: 'señales somáticas de límite' },
        { slug: 'niño-bueno', title: 'Jubilar al Personaje Del Hijo o Amigo Perfecto', axis: 'libertad de ser humano' },
        { slug: 'dinero-regalado', title: 'Cobrar y Valorar tu Trabajo Sin Descuentos por Culpa', axis: 'dignidad en el intercambio' },
        { slug: 'espacio-propio', title: 'Recuperar Tu Gusto, Música y Ritmo En Casa', axis: 'identidad cotidiana' },
        { slug: 'falso-si', title: 'Limpiar Tres "Sí" Que Hoy Son Pesados Para Ti', axis: 'renegociación honesta' },
        { slug: 'corazon-con-frontera', title: 'Amar Con Puerta Abierta Pero Con Marco Firme', axis: 'compasión soberana' },
        { slug: 'placer-sin-culpa', title: 'Disfrutar Un Gusto Sin Ganártelo Antes Sirviendo', axis: 'merecimiento natural' },
        { slug: 'cierre-rescate', title: 'Balance Mensual de Límites Honrados', axis: 'síntesis de cuidado propio' },
        { slug: 'pacto-fidelidad', title: 'Pacto de No Volver a Abandonarme Por Miedo', axis: 'alianza de integridad' }
      ]
    }
  };

  function buildGuide(archetypeKey, themeObj, index, aiSource) {
    const num = String(index + 1).padStart(2, '0');
    const info = ARCHETYPE_THEMES[archetypeKey];
    const code = `${archetypeKey}-${num}-${themeObj.slug}`.slice(0, 80);
    return {
      code,
      archetype_key: archetypeKey,
      title: `${info.label} · ${themeObj.title}`,
      subtitle: `Módulo terapéutico #${num} para integrar ${themeObj.axis}.`,
      reflection_prompt: `Observa con compasión cómo se manifiesta hoy ${themeObj.axis} en tus vínculos o decisiones, recordando la sombra de tu arquetipo (${info.coreShadow}).`,
      daily_practice: `Durante 10 minutos al despertar o antes de dormir, lleva una mano al ${info.somaticFocus}, exhala lento en 6 tiempos y escribe sin censura las 3 consignas de esta guía.`,
      prompts: [
        `1. ¿En qué escena concreta de esta semana apareció ${themeObj.axis} y qué intentaba proteger esa reacción en mí?`,
        `2. Si mi adulto consciente pudiera abrazar esta memoria ahora mismo, ¿qué verdad y qué límite amoroso nombraría respecto a ${themeObj.axis}?`,
        `3. ¿Qué micro-acción concreta y verificable haré en las próximas 24 horas para encarnar ${info.coreGift}?`
      ],
      somatic_anchor: `Respira profundo llevando atención suave a ${info.somaticFocus}; suelta los hombros y repite en voz baja durante 4 exhalaciones.`,
      shadow_work: `Trae a la luz cuando aparezca: ${info.coreShadow}. No te juzgues; obsérvalo como una vieja armadura que hoy ya puedes agradecer y soltar.`,
      affirmation: `Me habito con presencia amorosa, honro ${themeObj.axis} como puerta de conciencia y elijo vivir desde ${info.coreGift}.`,
      active: index === 0,
      ai_generated: true,
      source: aiSource || 'ai_bank'
    };
  }

  function getAll120Templates() {
    const out = [];
    Object.keys(ARCHETYPE_THEMES).forEach((key) => {
      ARCHETYPE_THEMES[key].themes.forEach((t, idx) => {
        out.push(buildGuide(key, t, idx, 'ai_bank_120'));
      });
    });
    return out;
  }

  function generateNewAiGuide(archetypeKey, themeHint) {
    const key = ARCHETYPE_THEMES[archetypeKey] ? archetypeKey : 'nino';
    const info = ARCHETYPE_THEMES[key];
    const cleanHint = String(themeHint || '').trim() || `profundización consciente en ${info.coreGift}`;
    const slug = cleanHint
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      .slice(0, 36) || 'integracion';
    const stamp = Date.now().toString(36).slice(-5);
    return buildGuide(
      key,
      {
        slug: `${slug}-${stamp}`,
        title: cleanHint.charAt(0).toUpperCase() + cleanHint.slice(1),
        axis: cleanHint.toLowerCase()
      },
      Math.floor(Math.random() * 69) + 30,
      'ai_custom_gen'
    );
  }

  return {
    ARCHETYPE_THEMES,
    getAll120Templates,
    generateNewAiGuide
  };
});

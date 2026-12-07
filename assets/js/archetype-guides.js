/**
 * Motor de Guías Mensuales de Escritura Terapéutica según Arquetipo
 * Rotación mensual (YYYY-MM) para: Niño Interior, Víctima, Saboteador y Complaciente.
 * Compatible con navegador (window.CATA_ARCHETYPE_GUIDES) y Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CATA_ARCHETYPE_GUIDES = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MONTHS_ES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  const ARCHETYPE_META = {
    nino: {
      key: 'nino',
      name: 'El Niño / La Niña Interior',
      color: '#c9a87a',
      shadow: 'Búsqueda inconsciente de rescate externo, miedo al abandono o dificultad para sostener límites adultos sin sentir culpa.',
      gift: 'Presencia lúdica, creatividad pura, confianza intuitiva y auto-maternaje / auto-paternaje compasivo.'
    },
    victima: {
      key: 'victima',
      name: 'La Víctima',
      color: '#748873',
      shadow: 'Sensación de estar atrapada sin salida, agotamiento por sentir que todo ocurre "contra ti" o cesión silenciosa de tu poder personal.',
      gift: 'Radar nítido de límites sanos y soberanía emocional; saber decir "no" con firmeza y paz.'
    },
    saboteador: {
      key: 'saboteador',
      name: 'El Saboteador',
      color: '#614d38',
      shadow: 'Procrastinación, autocrítica paralizante o rupturas justo antes de un gran avance por miedo inconsciente a ser vista o fracasar.',
      gift: 'Guardián de la Elección Consciente; transforma el miedo al cambio en disciplina serena y discernimiento.'
    },
    complaciente: {
      key: 'complaciente',
      name: 'El Complaciente (Negociador del Alma)',
      color: '#a77f60',
      shadow: 'Negociar tu paz, tu tiempo o tu verdad interna para comprar pertenencia, evitar conflictos o asegurar aprobación.',
      gift: 'Integridad innegociable y autoestima enraizada; dar desde la abundancia y nunca desde el miedo.'
    }
  };

  const ARCHETYPE_CYCLES = {
    nino: [
      {
        title: 'Abrazando al Niño Interior · Del Rescate a tu Autoridad Amorosa',
        focus: 'Identificar en qué áreas sigues esperando que alguien más te valide o rescate y comenzar a maternarte con firmeza.',
        somaticRitual: 'Coloca una mano en tu pecho y otra en tu abdomen durante 3 minutos. Inhala en 4 tiempos y exhala en 6 repitiendo internamente: "Hoy la adulta está aquí, estás a salvo conmigo".',
        mantra: 'Dejo de esperar que afuera llenen lo que hoy abrazo y sostengo dentro de mí.',
        weeks: [
          {
            title: 'Semana 1 · La Herida de Espera',
            prompt: 'Describe una situación reciente en la que te sentiste abandonada, ignorada o decepcionada esperando que otra persona adivinara lo que necesitabas.',
            reflectionQuestion: '¿Cuántos años sentías que tenías emocionalmente en ese momento y qué edad real tienes hoy?'
          },
          {
            title: 'Semana 2 · Carta de la Adulta a Tu Niña/o',
            prompt: 'Escríbele una carta sin censura a tu versión de 7 años explicándole qué decisiones vas a tomar tú como adulta esta semana para proteger su descanso y su paz.',
            reflectionQuestion: '¿Qué promesa concreta y pequeña le puedes cumplir hoy mismo?'
          },
          {
            title: 'Semana 3 · Límites Sin Culpa Infantil',
            prompt: 'Anota dos límites que has evitado poner por miedo a que dejen de quererte. Redacta exactamente cómo los vas a expresar con voz calma y adulta.',
            reflectionQuestion: '¿Qué emoción aparece en tu cuerpo cuando imaginas sostener ese límite?'
          },
          {
            title: 'Semana 4 · Juego, Gozo y Soberanía',
            prompt: 'Recuerda qué disfrutabas hacer antes de creer que debías "ganarte el amor". Diseña un espacio de 30 minutos semanales de disfrute gratuito sin productividad.',
            reflectionQuestion: '¿Qué cambia en tu energía cuando te das permiso de disfrutar sin justificarte?'
          }
        ]
      },
      {
        title: 'Sanando el Miedo al Abandono · Presencia y Raíz Propia',
        focus: 'Desactivar la hipervigilancia afectiva y construir un refugio interno que no colapse cuando otro toma distancia.',
        somaticRitual: 'Siéntate con los pies descalzos tocando el piso. Siente el peso de tus piernas sobre la silla y exhala largo soltando los hombros 3 veces seguidas.',
        mantra: 'La distancia de otros no define mi valor ni borra mi hogar interior.',
        weeks: [
          {
            title: 'Semana 1 · Señales de Alarma Afectiva',
            prompt: 'Observa qué disparadores (un mensaje sin responder, un tono serio, un plan cancelado) activan tu miedo al rechazo o abandono.',
            reflectionQuestion: '¿Qué historia catastrófica inventa tu mente en los primeros 5 minutos?'
          },
          {
            title: 'Semana 2 · Reprogramar la Soledad',
            prompt: 'Escribe sobre la diferencia entre estar sola y sentirte abandonada. Haz una lista de 5 momentos donde te sostuviste mejor de lo que pensabas.',
            reflectionQuestion: '¿Qué parte de tu historia olvidaste agradecer por haber sobrevivido?'
          },
          {
            title: 'Semana 3 · Pedir con Claridad Adulta',
            prompt: 'Transforma una queja silenciosa en una petición clara, directa y respetuosa sin reproches ni victimización.',
            reflectionQuestion: '¿Cómo se siente pedir desde tu dignidad en lugar de desde la carencia?'
          },
          {
            title: 'Semana 4 · Cierre de Ciclo y Anclaje',
            prompt: 'Resume qué cambió en tu sistema nervioso este mes al responderte a ti antes de buscar calma afuera.',
            reflectionQuestion: '¿Cuál será tu primer gesto de auto-cuidado cada mañana el próximo mes?'
          }
        ]
      },
      {
        title: 'Liberar la Carga Emocional Heredada · Inocencia Restaurada',
        focus: 'Devolver a tus figuras parentales las responsabilidades emocionales que cargaste siendo pequeña/o.',
        somaticRitual: 'Imagina que tienes una mochila invisible sobre los hombros. Inhala profundo y al exhalar deja caer los brazos a los lados soltando el peso hacia la tierra.',
        mantra: 'Honro mi origen y devuelvo con amor lo que nunca me correspondió cargar.',
        weeks: [
          {
            title: 'Semana 1 · Los Roles que Asumiste Temprano',
            prompt: '¿En qué momentos de tu infancia sentiste que tenías que ser la fuerte, la mediadora o quien cuidaba el ánimo de tu casa?',
            reflectionQuestion: '¿En qué vínculo actual sigues repitiendo ese mismo rol de salvadora?'
          },
          {
            title: 'Semana 2 · Ritual de Devolución por Escrito',
            prompt: 'Escribe una carta de liberación (no para enviar) devolviendo a papá, mamá o cuidadores sus miedos, enojos y expectativas no resueltas.',
            reflectionQuestion: '¿Qué espacio libre queda en tu pecho al soltar esa lealtad?'
          },
          {
            title: 'Semana 3 · Recibir Ayuda Sin Sospecha',
            prompt: 'Identifica dónde te cuesta recibir apoyo, dinero, afecto o descanso por sentir que luego "tendrás que pagar" emocionalmente.',
            reflectionQuestion: '¿Qué pequeño regalo o ayuda aceptarás esta semana dando solo las gracias?'
          },
          {
            title: 'Semana 4 · Tu Nueva Narrativa Vital',
            prompt: 'Escribe tu declaración de libertad emocional para el cierre de este mes, nombrando tus logros desde la calma y no desde la urgencia.',
            reflectionQuestion: '¿Qué versión de ti nace cuando ya no tienes que demostrar nada?'
          }
        ]
      },
      {
        title: 'Confianza Intuitiva · Del Control a la Seguridad Interna',
        focus: 'Calmar la necesidad de certeza absoluta aprendiendo a confiar en tu criterio adulto paso a paso.',
        somaticRitual: 'Frota tus palmas hasta sentir calor y colócalas suavemente sobre tus ojos cerrados durante 90 segundos respirando lento por la nariz.',
        mantra: 'No necesito controlarlo todo para sentirme protegida; confío en mi paso presente.',
        weeks: [
          {
            title: 'Semana 1 · Donde el Miedo Pide Garantías',
            prompt: 'Enumera qué decisiones estás posponiendo por esperar una certeza del 100% que nunca llega.',
            reflectionQuestion: '¿Qué es lo peor realista que podría pasar y cómo lo resolvería tu yo adulta?'
          },
          {
            title: 'Semana 2 · Mapa de Evidencias de Poder',
            prompt: 'Escribe 7 momentos de tu vida en los que atravesaste incertidumbre y saliste fortalecida.',
            reflectionQuestion: '¿Qué cualidad tuya te sacó adelante en todas esas ocasiones?'
          },
          {
            title: 'Semana 3 · Acción Mínima en Paz',
            prompt: 'Elige una decisión pendiente y da un primer paso concreto en las próximas 48 horas sin pedir cinco opiniones externas.',
            reflectionQuestion: '¿Cómo respondió tu cuerpo al escucharte a ti misma primero?'
          },
          {
            title: 'Semana 4 · Celebración e Integración',
            prompt: 'Documenta qué aprendiste sobre tu capacidad de sostenerte este mes.',
            reflectionQuestion: '¿Qué consejo le darías hoy a alguien que siente el mismo miedo que sentías hace 30 días?'
          }
        ]
      }
    ],
    victima: [
      {
        title: 'Del Desamparo a la Soberanía · Reclama tu Poder Personal',
        focus: 'Detectar dónde estás entregando tu agencia a las circunstancias, el pasado o terceras personas y recuperar tu capacidad de elección.',
        somaticRitual: 'Ponte de pie, separa los pies al ancho de tus caderas y presiona suavemente el suelo con las plantas mientras exhalas con sonido "Ahhh" 5 veces.',
        mantra: 'Suelto la queja que me paraliza y asumo con amor la parte que sí puedo transformar hoy.',
        weeks: [
          {
            title: 'Semana 1 · Auditoría del Lenguaje Interno',
            prompt: 'Anota todas las frases que repetiste esta semana que empiezan por "es que por culpa de...", "siempre me toca..." o "no tengo opción".',
            reflectionQuestion: '¿Cómo cambia cada frase si la reescribes empezando con "Yo elijo..." o "Hoy decido..."?'
          },
          {
            title: 'Semana 2 · La Ganancia Oculta del Inmovilismo',
            prompt: 'Con total honestidad compasiva: ¿de qué riesgo, rechazo o responsabilidad te protege quedarte en el lugar donde sientes que no puedes hacer nada?',
            reflectionQuestion: '¿Qué precio emocional te está costando seguir pagando esa supuesta protección?'
          },
          {
            title: 'Semana 3 · Tu Primer "No" Soberano',
            prompt: 'Identifica una dinámica injusta o desgastante que has tolerado en silencio. Escribe el guion claro y sereno de lo que ya no vas a aceptar.',
            reflectionQuestion: '¿Qué respeto ganas hacia ti misma en el instante en que dejas de negociar tu dignidad?'
          },
          {
            title: 'Semana 4 · De Espectadora a Autora',
            prompt: 'Diseña 3 micro-acciones bajo tu control total para las próximas 4 semanas, sin depender de que nadie más cambie primero.',
            reflectionQuestion: '¿En qué área recuperaste más energía este mes al dejar de esperar justicia externa?'
          }
        ]
      },
      {
        title: 'Límites Sagrados · Salir del Resentimiento Silencioso',
        focus: 'Transformar la rabia contenida por sentirte vulnerada en fronteras claras que protejan tu tiempo y salud mental.',
        somaticRitual: 'Sacude suavemente tus manos y brazos durante 60 segundos como si limpiaras agua de tus dedos para liberar tensión acumulada en el sistema nervioso.',
        mantra: 'Mis límites no son muros de rechazo; son las puertas que protegen mi paz.',
        weeks: [
          {
            title: 'Semana 1 · Inventario de Resentimientos',
            prompt: 'Escribe sin filtro a quién o a qué situación le guardas enojo por sentir que diste de más y no fuiste valorada.',
            reflectionQuestion: '¿En qué momento cruzaste tú misma tu propio límite antes de que el otro lo hiciera?'
          },
          {
            title: 'Semana 2 · Pedir sin Exigir ni Culpar',
            prompt: 'Redacta tres peticiones directas hacia personas de tu entorno usando hechos concretos en vez de reproches generales.',
            reflectionQuestion: '¿Qué miedo aparece ante la posibilidad de que te digan que no?'
          },
          {
            title: 'Semana 3 · Recuperar Tu Energía Dispersa',
            prompt: 'Haz una lista de dónde se te escapa el día resolviendo urgencias ajenas o rumiando conflictos pasados.',
            reflectionQuestion: '¿Qué bloque horario vas a blindar esta semana exclusivamente para tu proceso?'
          },
          {
            title: 'Semana 4 · Perdón Activo y Cierre',
            prompt: 'Escribe qué estás lista para soltar hoy no porque el pasado haya sido justo, sino porque tu futuro merece ligereza.',
            reflectionQuestion: '¿Qué cambió en tus hombros y mandíbula después de cerrar este mes?'
          }
        ]
      },
      {
        title: 'Desactivar la Lealtad al Sufrimiento · Merecimiento Consciente',
        focus: 'Cuestionar la creencia inconsciente de que el valor personal solo llega a través del sacrificio extremo.',
        somaticRitual: 'Lleva tus manos detrás del cuello, da un masaje circular suave durante 2 minutos y respira profundo expandiendo las costillas.',
        mantra: 'Puedo crecer, amar y prosperar desde la calma sin tener que pasar por el dolor.',
        weeks: [
          {
            title: 'Semana 1 · Los Guiones Familiares del Esfuerzo',
            prompt: '¿Qué escuchabas en tu familia sobre la vida, el dinero, el amor o el descanso? (Ej: "todo cuesta lágrimas", "nadie te regala nada").',
            reflectionQuestion: '¿Cuál de esas frases sigues comprobando inconscientemente como cierta?'
          },
          {
            title: 'Semana 2 · Micro-Dosis de Facilidad',
            prompt: 'Permítete simplificar una tarea pesada esta semana: delega, pide ayuda o elige la ruta amable en vez de la más difícil.',
            reflectionQuestion: '¿Sentiste culpa al no sufrir para lograrlo?'
          },
          {
            title: 'Semana 3 · Reescribir Tu Historia Sin Etiquetas',
            prompt: 'Vuelve a contar un evento difícil de tu pasado destacando los recursos internos que desarrollaste y no solo la herida.',
            reflectionQuestion: '¿Quién eres hoy más allá de lo que te ocurrió?'
          },
          {
            title: 'Semana 4 · Compromiso de Responsabilidad Amorosa',
            prompt: 'Establece un acuerdo escrito contigo para detectar rápido cuando vuelvas al papel de impotencia el próximo mes.',
            reflectionQuestion: '¿Cuál será tu pregunta ancla cuando aparezca la queja?'
          }
        ]
      },
      {
        title: 'Voz Firme y Calma Interior · Soberanía Cotidiana',
        focus: 'Consolidar la autonomía emocional en conversaciones difíciles sin caer ni en la sumisión ni en el ataque.',
        somaticRitual: 'Inhala en 4 segundos, sostén 2 segundos y exhala muy lento en 8 segundos durante 6 ciclos antes de responder cualquier conflicto.',
        mantra: 'Habito mi centro; respondo desde mi verdad y no desde la herida.',
        weeks: [
          {
            title: 'Semana 1 · Pausa Antes de Reaccionar',
            prompt: 'Registra una situación donde lograste hacer una pausa corporal antes de defenderte o victimizarte.',
            reflectionQuestion: '¿Qué viste distinto gracias a esos 10 segundos de silencio?'
          },
          {
            title: 'Semana 2 · Conversaciones Pendientes',
            prompt: 'Prepara el guion de una conversación honesta que has postergado, enfocándote en "yo siento / yo necesito".',
            reflectionQuestion: '¿Qué paz trae decir tu verdad aunque el resultado no esté garantizado?'
          },
          {
            title: 'Semana 3 · Soltar Necesidad de Tener Razón',
            prompt: 'Observa dónde prefieres tener razón y seguir herida antes que elegir soluciones prácticas y paz mental.',
            reflectionQuestion: '¿Qué puedes soltar hoy sin sentir que pierdes dignidad?'
          },
          {
            title: 'Semana 4 · Balance Mensual de Soberanía',
            prompt: 'Escribe tus tres mayores victorias de autonomía y límites durante este ciclo de 30 días.',
            reflectionQuestion: '¿Qué te agradeces hoy por haber dejado de tolerar?'
          }
        ]
      }
    ],
    saboteador: [
      {
        title: 'Desarmando al Crítico Interno · Del Boicot a la Disciplina Serena',
        focus: 'Entender de qué exposición, crítica o exigencia te intenta proteger el Saboteador cuando procrastinas o abandonas proyectos.',
        somaticRitual: 'Pon ambas palmas sobre tus muslos presionando suavemente hacia abajo. Baja la mirada, suelta la mandíbula y exhala 5 veces soltando la autoexigencia.',
        mantra: 'No necesito ser perfecta para merecer avanzar; elijo pasos reales hoy.',
        weeks: [
          {
            title: 'Semana 1 · Radiografía de Tu Boicot Favorito',
            prompt: 'Describe el momento exacto en que sueles frenar un proyecto, una relación sana o un hábito positivo (justo cuando todo empieza a fluir).',
            reflectionQuestion: '¿A qué fracaso, rechazo o éxito temes realmente si llegas hasta el final?'
          },
          {
            title: 'Semana 2 · Dialogar con el Crítico Interno',
            prompt: 'Escribe la voz exacta de tu crítico interno ("no eres suficiente", "llegas tarde", "para qué intentarlo") y respóndele desde la compasión adulta.',
            reflectionQuestion: '¿A la voz de quién de tu pasado se parece ese tono tan duro?'
          },
          {
            title: 'Semana 3 · Regla de los 15 Minutos Imperfectos',
            prompt: 'Elige una meta que estés evitando por perfeccionismo y comprométete a ejecutar 15 minutos diarios en versión "borrador humano" durante 5 días.',
            reflectionQuestion: '¿Qué pasó con la parálisis cuando bajaste la vara de perfección?'
          },
          {
            title: 'Semana 4 · Sostener Tu Expansión Sin Huir',
            prompt: 'Celebra por escrito lo que sí terminaste este mes sin minimizar tus avances con un "pero faltó mucho".',
            reflectionQuestion: '¿Cómo cambia tu confianza cuando cumples pequeños pactos contigo?'
          }
        ]
      },
      {
        title: 'Vencer la Parálisis por Análisis · Acción Enraizada',
        focus: 'Salir del exceso de planeación mental y dudas interminables para pasar al movimiento corporal concreto.',
        somaticRitual: 'Haz 60 segundos de movimiento físico suave (caminar por la habitación o estirar columna y brazos arriba) antes de sentarte a escribir o decidir.',
        mantra: 'La claridad aparece mientras camino, no mientras pienso sin moverme.',
        weeks: [
          {
            title: 'Semana 1 · Donde Pensar Sustituye al Actuar',
            prompt: 'Identifica en qué tema llevas semanas investigando, comparando o dudando sin tomar ninguna acción práctica.',
            reflectionQuestion: '¿Qué incomodidad física estás evitando sentir al postergar?'
          },
          {
            title: 'Semana 2 · Elegir Sin Garantía Perfecta',
            prompt: 'Toma 3 decisiones pequeñas pendientes hoy mismo en menos de 10 minutos cada una (responder, cancelar, inscribirte o cerrar).',
            reflectionQuestion: '¿Cuánta energía mental se liberó al cerrar ciclos abiertos?'
          },
          {
            title: 'Semana 3 · Cuidar el Descanso vs. Evadir',
            prompt: 'Distingue por escrito entre el descanso consciente que te nutre y la distracción entumecedora (redes, series, tareas falsas) que usas para evadir.',
            reflectionQuestion: '¿Qué emoción estaba debajo de tu última distracción prolongada?'
          },
          {
            title: 'Semana 4 · Compromiso de Continuidad',
            prompt: 'Crea un plan simple de 3 bloques semanales sostenibles para el próximo mes, sin agendas imposibles que luego abandonas.',
            reflectionQuestion: '¿Cuál es el ritmo realista en el que sí puedes florecer sin quemarte?'
          }
        ]
      },
      {
        title: 'Sanar el Miedo a Ser Vista · Visibilidad Segura',
        focus: 'Integrar las memorias donde brillar o destacar trajo envidia, crítica o rechazo, permitiendo tu expansión actual.',
        somaticRitual: 'Lleva tus hombros suavemente hacia atrás, abre el pecho e inhala lento imaginando una luz cálida que rodea tu espalda dándote respaldo.',
        mantra: 'Es seguro ser vista en mi verdad, mi talento y mi imperfección.',
        weeks: [
          {
            title: 'Semana 1 · El Precio de Brillar en Tu Historia',
            prompt: 'Recuerda una escena temprana donde fuiste juzgada o castigada tras mostrar orgullo, alegría o talento.',
            reflectionQuestion: '¿Dónde sigues bajando la voz o escondiendo tus logros hoy para no incomodar?'
          },
          {
            title: 'Semana 2 · Permiso de Ocupar Lugar',
            prompt: 'Escribe qué pasaría en tu vida si aceptaras cobrar lo justo, mostrar tu trabajo o vivir una relación recíproca sin sabotearte.',
            reflectionQuestion: '¿Qué le dirías a tu mente cuando te susurre "es demasiado bueno para durar"?'
          },
          {
            title: 'Semana 3 · Micro-Exposición Consciente',
            prompt: 'Comparte esta semana una idea, opinión o avance real en un espacio seguro (como la comunidad) venciendo el impulso de borrar o callar.',
            reflectionQuestion: '¿Qué aprendiste al comprobar que sobreviviste al mostrarte?'
          },
          {
            title: 'Semana 4 · Guardián de la Elección',
            prompt: 'Reconcíliate con tu Saboteador agradeciéndole su intención de protegerte y asignándole un nuevo trabajo: discernir con calma sin frenarte.',
            reflectionQuestion: '¿Qué puerta importante abriste este mes?'
          }
        ]
      },
      {
        title: 'Cerrar lo que Drena · Coherencia y Foco Interno',
        focus: 'Dejar de dispersarte en diez frentes a la vez para sostener con serenidad aquello que realmente transforma tu vida.',
        somaticRitual: 'Cierra los puños con fuerza durante 5 segundos y suéltalos de golpe exhalando por la boca. Repite 3 veces sintiendo ligereza en las manos.',
        mantra: 'Suelto la dispersión y honro lo esencial con presencia.',
        weeks: [
          {
            title: 'Semana 1 · Fugas de Enfoque',
            prompt: 'Lista todas las tareas, compromisos y metas secundarias que empiezas cuando quieres huir de tu meta principal.',
            reflectionQuestion: '¿Cuál es esa ÚNICA prioridad que si avanzaras este mes cambiaría todo?'
          },
          {
            title: 'Semana 2 · Renuncia Consciente',
            prompt: 'Anota 3 cosas que vas a dejar en pausa o soltar definitivamente para hacer espacio real en tu mente y calendario.',
            reflectionQuestion: '¿Qué alivio inmediato aparece cuando dejas de exigirte estar en todo?'
          },
          {
            title: 'Semana 3 · Sostener la Constancia en Días Grises',
            prompt: 'Escribe qué protocolo suave aplicarás los días en que no sientas motivación, evitando el todo-o-nada.',
            reflectionQuestion: '¿Cómo se ve el 20% de avance en un día difícil?'
          },
          {
            title: 'Semana 4 · Síntesis de Maestría Personal',
            prompt: 'Evalúa tu mes completado con mirada de maestra compasiva y registra los frutos de tu disciplina amable.',
            reflectionQuestion: '¿Qué parte de ti merece reconocimiento hoy?'
          }
        ]
      }
    ],
    complaciente: [
      {
        title: 'La Voz Que Habita En Mí · Dejar de Traicionarte por Encajar',
        focus: 'Detectar dónde estás diciendo "sí" por miedo al conflicto mientras por dentro se acumula agotamiento o resentimiento.',
        somaticRitual: 'Coloca suavemente las yemas de tus dedos sobre la garganta y el pecho. Tararea un sonido grave ("Mmmm") durante 60 segundos para liberar el centro de tu voz.',
        mantra: 'Mi paz vale más que cualquier aprobación externa; elijo ser leal a mí.',
        weeks: [
          {
            title: 'Semana 1 · El Inventario de los "Sí" Falsos',
            prompt: 'Anota 5 momentos recientes en los que accediste a algo por compromiso, culpa o miedo a quedar mal.',
            reflectionQuestion: '¿Qué sentiste en el estómago o en la garganta justo en el segundo en que dijiste "sí"?'
          },
          {
            title: 'Semana 2 · El Mito de No Causar Molestias',
            prompt: 'Escribe sobre qué aprendiste acerca del conflicto en tu casa: ¿ser querida significaba no incomodar ni exigir nada?',
            reflectionQuestion: '¿Quién te está amando de verdad si solo te acepta cuando te anulas?'
          },
          {
            title: 'Semana 3 · La Regla de las 24 Horas',
            prompt: 'Esta semana responde a toda petición diciendo: "Déjame revisar mi agenda y mañana te confirmo". Practica decir al menos dos "no" amables y sin sobre-explicar.',
            reflectionQuestion: '¿Qué descubriste que pasó realmente cuando no diste diez excusas?'
          },
          {
            title: 'Semana 4 · Tu Verdad Sin Máscaras',
            prompt: 'Redacta un manifiesto personal de tus valores y necesidades no negociables en vínculos, familia y trabajo.',
            reflectionQuestion: '¿Qué relación se volvió más honesta este mes gracias a tu autenticidad?'
          }
        ]
      },
      {
        title: 'Soltar la Culpa al Priorizarte · Autoestima Enraizada',
        focus: 'Entender que sentir culpa al cuidarte no significa que estés haciendo algo malo, sino que estás rompiendo un condicionamiento antiguo.',
        somaticRitual: 'Abraza tus propios hombros cruzando los brazos, balancéate suavemente de lado a lado durante 2 minutos regulando tu ritmo cardíaco.',
        mantra: 'Elegirme no es egoísmo; es el cimiento de un amor verdadero y libre.',
        weeks: [
          {
            title: 'Semana 1 · Anatomía de Tu Culpa',
            prompt: 'Describe la última vez que te sentiste culpable por descansar, decir que no, o elegir lo que tú querías.',
            reflectionQuestion: '¿De quién es la decepción que intentas evitar a costa de tu propia energía?'
          },
          {
            title: 'Semana 2 · Separar Compasión de Rescate',
            prompt: 'Haz dos columnas: qué significa acompañar con empatía vs. resolver la incomodidad ajena cargando lo que no es tuyo.',
            reflectionQuestion: '¿A quién le estás quitando la oportunidad de madurar por sobreprotegerle?'
          },
          {
            title: 'Semana 3 · Cita Semanal Innegociable Contigo',
            prompt: 'Bloquea dos horas esta semana para ti y sostenlas incluso si surge un favor de último minuto que no sea emergencia vital.',
            reflectionQuestion: '¿Cómo te trataste al honrar tu propia cita?'
          },
          {
            title: 'Semana 4 · Cosecha de Presencia',
            prompt: 'Registra cuánta energía recuperaste este mes al dejar de gestionar las emociones de los demás.',
            reflectionQuestion: '¿Qué cambio físico notaste en tu descanso y en tu sonrisa?'
          }
        ]
      },
      {
        title: 'Autenticidad en el Desacuerdo · Amor Sin Sumisión',
        focus: 'Aprender a disentir, expresar incomodidad y sostener la tensión temporal de un límite sin salir corriendo a pedir perdón.',
        somaticRitual: 'Siéntate erguida, inhala expandiendo el pecho y exhala con labios entreabiertos suavizando las manos sobre tus rodillas 5 veces.',
        mantra: 'Puedo amarte profundamente y al mismo tiempo no estar de acuerdo contigo.',
        weeks: [
          {
            title: 'Semana 1 · Lo Que Callas Por Miedo Al Alejamiento',
            prompt: 'Escribe sin filtros aquello que llevas meses guardándote con alguien cercano para "llevar la fiesta en paz".',
            reflectionQuestion: '¿Es realmente paz si por dentro vives en guerra contigo misma?'
          },
          {
            title: 'Semana 2 · Tolerar la Incomodidad Ajena',
            prompt: 'Recuerda que las emociones de otro adulto cuando dices "no" le pertenecen al otro adulto. Practica quedarte serena sin corregir ni suavizar en exceso tu límite.',
            reflectionQuestion: '¿Qué pasó los 3 minutos posteriores a sostener tu silencio?'
          },
          {
            title: 'Semana 3 · Dar Desde la Abundancia',
            prompt: 'Anota qué ayudas o detalles quieres seguir ofreciendo este mes únicamente porque te nacen del gozo y nunca por obligación.',
            reflectionQuestion: '¿Cómo cambia la calidad de tu entrega cuando es 100% libre?'
          },
          {
            title: 'Semana 4 · Celebrar Tu Voz Real',
            prompt: 'Escribe sobre la experiencia más liberadora que viviste este mes al expresarte con claridad.',
            reflectionQuestion: '¿Qué versión más liviana de ti emerge al dejar de actuar para caer bien?'
          }
        ]
      },
      {
        title: 'Reciprocidad Sagrada · Elegir Vínculos Equilibrados',
        focus: 'Observar el balance real entre lo que das y lo que recibes, abriéndote a vínculos donde no tengas que comprar pertenencia.',
        somaticRitual: 'Coloca ambas manos abiertas sobre el corazón durante 2 minutos sintiendo los latidos y agradeciendo tu fidelidad contigo misma.',
        mantra: 'Merezco vínculos donde pueda descansar tal como soy, sin esforzarme por encajar.',
        weeks: [
          {
            title: 'Semana 1 · Mapa de Reciprocidad',
            prompt: 'Analiza tus 4 vínculos o espacios principales (trabajo, pareja, familia, amistades): ¿en cuáles das el 80% y recibes el 20%?',
            reflectionQuestion: '¿Qué patrón de complacencia sostiene ese desequilibrio?'
          },
          {
            title: 'Semana 2 · Decir Lo Que Sí Deseas',
            prompt: 'Deja de responder "lo que tú prefieras" o "como tú digas". Practica elegir restaurante, horario, plan o criterio propio durante 7 días.',
            reflectionQuestion: '¿Qué gustos tuyos olvidaste escuchar durante los últimos años?'
          },
          {
            title: 'Semana 3 · Aceptar Sin Compensar',
            prompt: 'Cuando recibas un cumplido, favor o pago, recíbelo sin devolver inmediatamente otro favor para "quedar a mano".',
            reflectionQuestion: '¿Por qué te incomoda recibir sin sentir que debes algo?'
          },
          {
            title: 'Semana 4 · Integración y Nuevo Ciclo',
            prompt: 'Haz el cierre de tu mes reconociendo tu crecimiento emocional y prepara tu intención para tu próximo Quiz Mensual de Arquetipo.',
            reflectionQuestion: '¿Qué tanto más cerca estás hoy de tu propia voz?'
          }
        ]
      }
    ]
  };

  function resolveArchetypeKey(raw) {
    const val = String(raw || '').toLowerCase();
    if (val.includes('vict')) return 'victima';
    if (val.includes('sabo')) return 'saboteador';
    if (val.includes('compl')) return 'complaciente';
    return 'nino';
  }

  function getCurrentMonthKey(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  function formatMonthLabel(monthKey) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
    if (!match) return getCurrentMonthKey();
    const year = parseInt(match[1], 10);
    const monthIndex = parseInt(match[2], 10) - 1;
    const monthName = MONTHS_ES[monthIndex] || match[2];
    return `${monthName} ${year}`;
  }

  function getMonthlyGuide(archetypeInput, monthKeyInput) {
    const key = resolveArchetypeKey(archetypeInput);
    const meta = ARCHETYPE_META[key] || ARCHETYPE_META.nino;
    const monthKey = /^\d{4}-\d{2}$/.test(String(monthKeyInput || ''))
      ? String(monthKeyInput)
      : getCurrentMonthKey();

    const parts = monthKey.split('-');
    const year = parseInt(parts[0], 10) || 2026;
    const month = parseInt(parts[1], 10) || 1;
    const cycles = ARCHETYPE_CYCLES[key] || ARCHETYPE_CYCLES.nino;
    const cycleIndex = Math.abs((year * 12 + (month - 1)) % cycles.length);
    const cycle = cycles[cycleIndex];

    return {
      archetypeKey: key,
      archetypeName: meta.name,
      color: meta.color,
      shadow: meta.shadow,
      gift: meta.gift,
      monthKey,
      monthLabel: formatMonthLabel(monthKey),
      cycleIndex: cycleIndex + 1,
      title: cycle.title,
      focus: cycle.focus,
      somaticRitual: cycle.somaticRitual,
      mantra: cycle.mantra,
      weeks: cycle.weeks
    };
  }

  return {
    ARCHETYPE_META,
    getCurrentMonthKey,
    formatMonthLabel,
    resolveArchetypeKey,
    getMonthlyGuide
  };
});

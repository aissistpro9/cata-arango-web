/**
 * Módulo de Checkout de Pagos BOLD
 * Catalina Arango — Trascendamos Juntos
 * 
 * Implementa la integración del Botón de Pagos de Bold Colombia
 * Conectado con la lógica de firma de servidor (github:diegosarmiento11/bold-payments)
 */

(function () {
  'use strict';

  let currentProduct = null;
  let currentCurrency = 'COP'; // COP o USD
  let currentGateway = 'bold'; // bold, paypal o western
  let paypalConfig = { enabled: false, clientId: '', env: 'sandbox', currency: 'USD' };
  let paypalConfigLoaded = false;
  let paypalSdkPromise = null;
  let paypalButtonsRendered = false;

  // Formateadores numéricos
  const formatCOP = (num) => '$' + Number(num).toLocaleString('es-CO') + ' COP';
  const formatUSD = (num) => '$' + Number(num).toLocaleString('en-US') + ' USD';

  // Inyectar el HTML del modal al DOM
  function createCheckoutModal() {
    if (document.getElementById('boldCheckoutModal')) return;

    const modalHtml = `
      <div id="boldCheckoutModal" class="bold-modal-overlay" style="display:none;" aria-hidden="true" role="dialog">
        <div class="bold-modal-container">
          
          <!-- Encabezado del Modal -->
          <div class="bold-modal-header">
            <div class="bold-modal-header-branding">
              <img src="assets/images/LOGO_SOL_Y_LUNA-removebg.png" alt="Sol y Luna" class="bold-modal-logo">
              <div>
                <span class="bold-modal-eyebrow">PASARELA OFICIAL DE PAGO</span>
                <h3 id="boldModalTitle" class="bold-modal-title">Finalizar Reserva</h3>
              </div>
            </div>
            <button type="button" class="bold-modal-close" onclick="window.closeBoldCheckout()" aria-label="Cerrar ventana">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <!-- Cuerpo del Modal -->
          <div class="bold-modal-body">
            
            <!-- Resumen del Servicio Seleccionado -->
            <div class="bold-product-card">
              <div class="bold-product-meta">
                <span id="boldProductBadge" class="bold-product-badge">Mentoría 1 a 1</span>
                <span id="boldProductDuration" class="bold-product-duration">1 Hora (60 min)</span>
              </div>
              <h4 id="boldProductName" class="bold-product-name">Regreso a Ti</h4>
              <p id="boldProductDesc" class="bold-product-desc">
                Identificación del bloqueo emocional raíz y reconexión consciente.
              </p>
              
              <div class="bold-price-row">
                <div>
                  <span class="bold-price-label">Inversión Total:</span>
                  <div class="bold-price-wrap">
                    <span id="boldPriceValue" class="bold-price-value">$360.000 COP</span>
                    <span id="boldPriceSecondary" class="bold-price-sec">($88 USD)</span>
                  </div>
                </div>

                <!-- Selector de Moneda -->
                <div class="bold-currency-toggle">
                  <button type="button" class="bold-cur-btn active" data-cur="COP" onclick="window.setBoldCurrency('COP')">COP</button>
                  <button type="button" class="bold-cur-btn" data-cur="USD" onclick="window.setBoldCurrency('USD')">USD</button>
                </div>
              </div>
            </div>

            <!-- Formulario de Datos del Paciente / Alumno -->
            <form id="boldCheckoutForm" onsubmit="window.handleBoldSubmit(event)" class="bold-form">
              <div class="bold-form-group">
                <label for="boldCustomerName">Nombre Completo *</label>
                <input type="text" id="boldCustomerName" required placeholder="Tu nombre y apellido" class="bold-input">
              </div>

              <div class="bold-form-row">
                <div class="bold-form-group">
                  <label for="boldCustomerEmail">Correo Electrónico *</label>
                  <input type="email" id="boldCustomerEmail" required placeholder="tucorreo@ejemplo.com" class="bold-input">
                </div>
                <div class="bold-form-group">
                  <label for="boldCustomerPhone">WhatsApp / Teléfono *</label>
                  <input type="tel" id="boldCustomerPhone" required placeholder="+57 300 000 0000" class="bold-input">
                </div>
              </div>

              <div class="bold-form-group" id="boldPasswordWrap">
                <label for="boldCustomerPassword">Contraseña para tu Hoja de Vida Holística *</label>
                <input type="password" id="boldCustomerPassword" minlength="6" placeholder="Mínimo 6 caracteres (crea o ingresa tu clave)" class="bold-input">
                <span style="display: block; font-size: 0.74rem; color: #7a6f63; margin-top: 0.35rem;">
                  Con tu correo y contraseña guardaremos tus pagos, quizzes mensuales y tu Hoja de Vida Holística en <a href="/mi-espacio" target="_blank" style="color: #8c7355; text-decoration: underline;">Mi Espacio</a>.
                </span>
              </div>

              <div id="boldSessionActiveBadge" style="display: none; padding: 0.65rem 0.9rem; border-radius: 10px; background: #eef4ec; border: 1px solid #b5c9b0; color: #2f422b; font-size: 0.82rem; font-weight: 600; margin-bottom: 0.75rem;">
                ✦ Sesión holística activa — tu compra se guardará en tu Hoja de Vida Holística.
              </div>

              <div id="boldCheckoutAlert" style="display: none; padding: 0.9rem 1rem; border-radius: 10px; background: #fdf2ef; border: 1px solid #e6b8ad; color: #7a271a; font-size: 0.85rem; margin-bottom: 0.85rem; line-height: 1.45;"></div>

              <!-- Selector de Pasarela de Pago (Bold / PayPal / Western Union) -->
              <div id="checkoutGatewaySelector" class="checkout-gateway-selector" style="display: block;">
                <span class="checkout-gateway-label">Elige tu medio de pago seguro</span>
                <div class="checkout-gateway-tabs" style="grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));">
                  <button type="button" class="checkout-gateway-btn active" data-gateway="bold" onclick="window.setCheckoutGateway('bold')">
                    <span class="checkout-gateway-btn-title">
                      <span class="material-symbols-outlined" style="font-size: 18px;">account_balance</span>
                      <span>Bold (Colombia)</span>
                    </span>
                    <span class="checkout-gateway-btn-sub">PSE, Tarjetas · COP o USD</span>
                  </button>
                  <button type="button" class="checkout-gateway-btn" id="paypalGatewayTabBtn" data-gateway="paypal" style="display: none;" onclick="window.setCheckoutGateway('paypal')">
                    <span class="checkout-gateway-btn-title">
                      <span class="material-symbols-outlined" style="font-size: 18px;">public</span>
                      <span>PayPal (Internacional)</span>
                    </span>
                    <span class="checkout-gateway-btn-sub">PayPal o Tarjeta · USD</span>
                  </button>
                  <button type="button" class="checkout-gateway-btn" data-gateway="western" onclick="window.setCheckoutGateway('western')">
                    <span class="checkout-gateway-btn-title">
                      <span class="material-symbols-outlined" style="font-size: 18px;">payments</span>
                      <span>Western Union</span>
                    </span>
                    <span class="checkout-gateway-btn-sub">Giro internacional · MTCN</span>
                  </button>
                </div>
              </div>

              <!-- Banner de Medios de Pago Aceptados -->
              <div class="bold-badges-container">
                <div class="bold-badges-header">
                  <span class="material-symbols-outlined">lock</span>
                  <span>Pagos 100% cifrados y protegidos:</span>
                </div>
                <div class="bold-methods-list">
                  <span class="bold-method-pill">Tarjetas de Crédito y Débito</span>
                  <span class="bold-method-pill">PSE (Colombia)</span>
                  <span class="bold-method-pill">PayPal Internacional (USD)</span>
                  <span class="bold-method-pill">Western Union</span>
                  <span class="bold-method-pill">Cifrado SSL 256 bits</span>
                </div>
              </div>

              <!-- Botones de Acción Bold -->
              <div id="boldActionsStack" class="bold-actions-stack">
                <button type="submit" id="boldSubmitBtn" class="btn btn-primary bold-btn-submit">
                  <span class="material-symbols-outlined">shield_with_heart</span>
                  <span>Continuar al Pago Seguro con Bold</span>
                </button>
              </div>

              <!-- Contenedor PayPal Smart Buttons -->
              <div id="paypalCheckoutArea" class="checkout-paypal-box" style="display: none;">
                <p class="checkout-paypal-note">
                  <span class="material-symbols-outlined" style="font-size: 17px; color: #4e614e;">verified_user</span>
                  <span>Completa tus datos arriba y haz clic en PayPal para pagar en <strong>USD</strong> de forma cifrada e inmediata.</span>
                </p>
                <div id="paypalProcessingStatus" class="checkout-paypal-status">
                  <span class="material-symbols-outlined" style="font-size: 18px; animation: spin 1s infinite linear;">sync</span>
                  <span id="paypalStatusText">Confirmando tu pago seguro con PayPal...</span>
                </div>
                <div id="paypalButtonsMount"></div>
              </div>

              <!-- Contenedor Western Union -->
              <div id="westernUnionCheckoutArea" style="display: none; background: #fbf8f1; border: 1.5px solid #d7c3a3; border-radius: 14px; padding: 1.15rem 1.25rem; margin-top: 0.25rem;">
                <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.75rem; color: #3d342d;">
                  <span class="material-symbols-outlined" style="font-size: 20px; color: #8c7355;">payments</span>
                  <strong style="font-size: 0.95rem;">Datos para Giro por Western Union</strong>
                </div>
                <div style="background: #ffffff; border: 1px solid #e6dccb; border-radius: 10px; padding: 0.85rem 1rem; font-size: 0.86rem; color: #2f342e; display: flex; flex-direction: column; gap: 0.4rem; margin-bottom: 0.85rem;">
                  <div><strong>Nombre:</strong> Aura Catalina Arango Rivera</div>
                  <div><strong>Cédula:</strong> 1017169286</div>
                  <div><strong>Ciudad:</strong> Medellín, Antioquia (Colombia)</div>
                  <div><strong>Valor a enviar:</strong> <span id="wuAmountDisplay" style="color: #8c7355; font-weight: 700;">$88 USD</span></div>
                </div>
                <p style="font-size: 0.82rem; color: #5a4f44; line-height: 1.5; margin: 0 0 0.9rem;">
                  Realiza tu giro en cualquier punto o app de <strong>Western Union</strong> y envíanos el comprobante o número <strong>MTCN</strong> por WhatsApp o al correo <strong>trascedamosjuntos89@gmail.com</strong> para confirmar tu pago y activar tu acceso de inmediato.
                </p>
                <div style="display: flex; flex-direction: column; gap: 0.55rem;">
                  <button type="button" class="btn btn-primary" style="width: 100%; border: none; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem;" onclick="window.sendWesternUnionReceipt('whatsapp')">
                    <span class="material-symbols-outlined" style="font-size: 18px;">send</span>
                    <span>Enviar comprobante Western Union</span>
                  </button>
                  <button type="button" class="btn btn-outline" style="width: 100%; cursor: pointer; font-size: 0.82rem; padding: 0.65rem 1rem; display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;" onclick="window.sendWesternUnionReceipt('email')">
                    <span class="material-symbols-outlined" style="font-size: 16px;">mail</span>
                    <span>O enviar comprobante por Correo (trascedamosjuntos89@gmail.com)</span>
                  </button>
                </div>
              </div>

              <p class="bold-security-footnote">
                Al continuar serás redirigido a la pasarela de pagos segura y certificada. Recibirás tu confirmación de reserva y comprobante digital en tu correo electrónico.
              </p>
            </form>

          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);

    // Pre-cargar el script oficial de Bold en segundo plano
    if (!document.querySelector('script[src="https://checkout.bold.co/library/boldPaymentButton.js"]')) {
      const script = document.createElement('script');
      script.src = 'https://checkout.bold.co/library/boldPaymentButton.js';
      script.async = true;
      document.head.appendChild(script);
    }
  }

  // Abrir Modal con Producto
  window.openBoldCheckout = function (productId, preferredCurrency) {
    createCheckoutModal();

    const config = window.BOLD_CONFIG || {};
    const product = config.products ? config.products[productId] : null;

    if (!product) {
      console.warn('Producto no encontrado en BOLD_CONFIG:', productId);
      window.location.href = '/contacto';
      return;
    }

    currentProduct = product;
    currentCurrency = preferredCurrency || config.defaultCurrency || 'COP';

    // Rellenar datos en la interfaz
    document.getElementById('boldProductName').textContent = product.name;
    document.getElementById('boldProductBadge').textContent = product.badge || product.category;
    document.getElementById('boldProductDuration').textContent = product.duration || '';
    document.getElementById('boldProductDesc').textContent = product.description || '';

    // Prellenar nombre y correo si ya se ingresaron en el escáner o formulario
    const nameField = document.getElementById('boldCustomerName');
    const emailField = document.getElementById('boldCustomerEmail');
    if (nameField && !nameField.value) {
      const detectedName = (typeof window.userName !== 'undefined' && window.userName && window.userName !== 'Buscadora') 
        ? window.userName 
        : (document.getElementById('contactName')?.value || '');
      if (detectedName) nameField.value = detectedName;
    }
    if (emailField && !emailField.value) {
      const detectedEmail = (typeof window.userEmail !== 'undefined' && window.userEmail) 
        ? window.userEmail 
        : (document.getElementById('contactEmail')?.value || '');
      if (detectedEmail) emailField.value = detectedEmail;
    }

    const userToken = localStorage.getItem('cata_user_token') || sessionStorage.getItem('cata_user_token') || '';
    const pwWrap = document.getElementById('boldPasswordWrap');
    const pwInput = document.getElementById('boldCustomerPassword');
    const sessionBadge = document.getElementById('boldSessionActiveBadge');
    const alertBox = document.getElementById('boldCheckoutAlert');
    if (alertBox) {
      alertBox.style.display = 'none';
      alertBox.innerHTML = '';
    }
    if (userToken) {
      if (pwWrap) pwWrap.style.display = 'none';
      if (pwInput) pwInput.required = false;
      if (sessionBadge) sessionBadge.style.display = 'block';
    } else {
      if (pwWrap) pwWrap.style.display = 'block';
      if (pwInput) pwInput.required = true;
      if (sessionBadge) sessionBadge.style.display = 'none';
    }

    // Sincronizar botones de selector de moneda
    document.querySelectorAll('.bold-cur-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-cur') === currentCurrency);
    });

    updatePriceDisplay();
    initPayPalConfigIfNeeded();
    window.setCheckoutGateway(currentCurrency === 'USD' && paypalConfig.enabled ? 'paypal' : 'bold');

    const modal = document.getElementById('boldCheckoutModal');
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  };

  // Cerrar Modal
  window.closeBoldCheckout = function () {
    const modal = document.getElementById('boldCheckoutModal');
    if (modal) {
      modal.style.display = 'none';
      modal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }
  };

  // Cambiar Moneda (COP / USD)
  window.setBoldCurrency = function (curr) {
    currentCurrency = curr;
    document.querySelectorAll('.bold-cur-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-cur') === curr);
    });
    if (curr === 'COP' && currentGateway === 'paypal') {
      window.setCheckoutGateway('bold');
    }
    updatePriceDisplay();
  };

  function showCheckoutAlert(message, extraOpts) {
    const alertBox = document.getElementById('boldCheckoutAlert');
    if (!alertBox) return;
    alertBox.style.display = 'block';
    alertBox.textContent = message || 'Verifica tus datos para continuar.';
    if (extraOpts && extraOpts.requiresUpgrade && extraOpts.upgradeProductId) {
      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn btn-primary';
      upBtn.style.cssText = 'margin-top: 0.75rem; width: 100%; font-size: 0.85rem;';
      upBtn.textContent = 'Continuar con el Plan Mensual ($55 USD / mes)';
      upBtn.onclick = function () {
        window.openBoldCheckout(extraOpts.upgradeProductId, currentCurrency);
      };
      alertBox.appendChild(document.createElement('br'));
      alertBox.appendChild(upBtn);
    }
  }

  function clearCheckoutAlert() {
    const alertBox = document.getElementById('boldCheckoutAlert');
    if (alertBox) {
      alertBox.style.display = 'none';
      alertBox.innerHTML = '';
    }
  }

  async function initPayPalConfigIfNeeded() {
    const selector = document.getElementById('checkoutGatewaySelector');
    const paypalTab = document.getElementById('paypalGatewayTabBtn');
    if (selector) selector.style.display = 'block';

    if (paypalConfigLoaded) {
      if (paypalTab) paypalTab.style.display = paypalConfig.enabled ? '' : 'none';
      return paypalConfig;
    }
    try {
      const res = await fetch('/api/paypal-config', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data && data.enabled && data.clientId) {
        paypalConfig = data;
      }
    } catch (err) {
      console.warn('No se pudo consultar configuración de PayPal:', err);
    } finally {
      paypalConfigLoaded = true;
      if (selector) selector.style.display = 'block';
      if (paypalTab) paypalTab.style.display = paypalConfig.enabled ? '' : 'none';
    }
    return paypalConfig;
  }

  function loadPayPalSdk() {
    if (!paypalConfig.enabled || !paypalConfig.clientId) {
      return Promise.reject(new Error('PayPal no está configurado.'));
    }
    if (window.paypal && typeof window.paypal.Buttons === 'function') {
      return Promise.resolve(window.paypal);
    }
    if (paypalSdkPromise) return paypalSdkPromise;

    paypalSdkPromise = new Promise((resolve, reject) => {
      const existing = document.getElementById('paypal-js-sdk');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.paypal));
        existing.addEventListener('error', () => reject(new Error('No se pudo cargar el SDK de PayPal.')));
        return;
      }
      const script = document.createElement('script');
      script.id = 'paypal-js-sdk';
      script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(paypalConfig.clientId)}&currency=USD&intent=capture&locale=es_CO`;
      script.async = true;
      script.onload = () => {
        if (window.paypal && typeof window.paypal.Buttons === 'function') {
          resolve(window.paypal);
        } else {
          reject(new Error('SDK de PayPal no inicializó correctamente.'));
        }
      };
      script.onerror = () => {
        paypalSdkPromise = null;
        reject(new Error('Error cargando PayPal. Verifica tu conexión e intenta de nuevo.'));
      };
      document.head.appendChild(script);
    });

    return paypalSdkPromise;
  }

  function validateCheckoutFormForPayPal() {
    const nameEl = document.getElementById('boldCustomerName');
    const emailEl = document.getElementById('boldCustomerEmail');
    const phoneEl = document.getElementById('boldCustomerPhone');
    const pwEl = document.getElementById('boldCustomerPassword');
    const userToken = localStorage.getItem('cata_user_token') || sessionStorage.getItem('cata_user_token') || '';

    const name = (nameEl?.value || '').trim();
    const email = (emailEl?.value || '').trim();
    const phone = (phoneEl?.value || '').trim();
    const password = pwEl?.value || '';

    if (!name) {
      showCheckoutAlert('Por favor ingresa tu nombre completo antes de continuar con PayPal.');
      nameEl?.focus();
      return null;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showCheckoutAlert('Por favor ingresa un correo electrónico válido antes de continuar con PayPal.');
      emailEl?.focus();
      return null;
    }
    if (!phone) {
      showCheckoutAlert('Por favor ingresa tu número de WhatsApp o teléfono.');
      phoneEl?.focus();
      return null;
    }
    if (!userToken && password.length < 6) {
      showCheckoutAlert('Crea o ingresa una contraseña de mínimo 6 caracteres para guardar tu Hoja de Vida Holística.');
      pwEl?.focus();
      return null;
    }

    clearCheckoutAlert();
    return { name, email, phone, password, userToken };
  }

  async function renderPayPalButtonsIfNeeded() {
    const mount = document.getElementById('paypalButtonsMount');
    const statusBox = document.getElementById('paypalProcessingStatus');
    const statusText = document.getElementById('paypalStatusText');
    if (!mount) return;
    if (paypalButtonsRendered && mount.childElementCount > 0) return;

    mount.innerHTML = '<div style="text-align:center; padding: 0.75rem; font-size: 0.82rem; color: #6b6156;">Cargando botón seguro de PayPal...</div>';

    try {
      const paypal = await loadPayPalSdk();
      mount.innerHTML = '';

      paypal.Buttons({
        style: {
          layout: 'vertical',
          color: 'gold',
          shape: 'pill',
          label: 'paypal',
          height: 46
        },
        onClick: function (_data, actions) {
          const valid = validateCheckoutFormForPayPal();
          if (!valid) {
            return actions.reject();
          }
          return actions.resolve();
        },
        createOrder: async function () {
          if (!currentProduct) throw new Error('No hay un servicio seleccionado.');
          const form = validateCheckoutFormForPayPal();
          if (!form) throw new Error('Completa tus datos para continuar.');

          const reqHeaders = { 'Content-Type': 'application/json' };
          if (form.userToken) {
            reqHeaders['Authorization'] = 'Bearer ' + form.userToken;
          }

          const res = await fetch('/api/paypal-create-order', {
            method: 'POST',
            headers: reqHeaders,
            body: JSON.stringify({
              serviceId: currentProduct.id,
              customerName: form.name,
              customerEmail: form.email,
              customerPhone: form.phone,
              customerPassword: form.password
            })
          });

          const data = await res.json().catch(() => null);
          if (!res.ok || !data || !data.ok || !data.paypalOrderId) {
            showCheckoutAlert(
              (data && data.error) || 'No se pudo iniciar la orden con PayPal. Intenta nuevamente.',
              data || null
            );
            throw new Error((data && data.error) || 'Error creando orden PayPal');
          }

          if (data.userToken) {
            localStorage.setItem('cata_user_token', data.userToken);
            localStorage.setItem('cata_user_email', form.email.toLowerCase());
            localStorage.setItem('cata_user_name', form.name);
          }

          return data.paypalOrderId;
        },
        onApprove: async function (data) {
          clearCheckoutAlert();
          if (statusBox) {
            statusBox.style.display = 'flex';
            if (statusText) statusText.textContent = 'Confirmando tu pago seguro con PayPal...';
          }

          const res = await fetch('/api/paypal-capture-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paypalOrderId: data.orderID })
          });

          const capture = await res.json().catch(() => null);
          if (!res.ok || !capture || !capture.ok) {
            if (statusBox) statusBox.style.display = 'none';
            showCheckoutAlert(
              (capture && capture.error) || 'No pudimos confirmar el cobro en PayPal. Si se realizó un cargo, contáctanos por WhatsApp.'
            );
            return;
          }

          const customerName = document.getElementById('boldCustomerName')?.value.trim() || '';
          const serviceName = capture.serviceName || currentProduct?.name || 'Proceso Holístico';
          const amount = capture.amount || currentProduct?.priceUSD || '';

          sessionStorage.setItem('cata_last_order', JSON.stringify({
            orderId: capture.orderId,
            captureId: capture.captureId || '',
            gateway: 'paypal',
            serviceName,
            amount,
            currency: 'USD',
            customerName,
            date: new Date().toISOString()
          }));

          window.location.href = `/pago-confirmado?orderId=${encodeURIComponent(capture.orderId)}` +
            `&gateway=paypal` +
            `&servicio=${encodeURIComponent(serviceName)}` +
            `&monto=${encodeURIComponent(amount)}` +
            `&moneda=USD` +
            `&nombre=${encodeURIComponent(customerName)}`;
        },
        onCancel: function () {
          if (statusBox) statusBox.style.display = 'none';
          showCheckoutAlert('Pago con PayPal cancelado. Puedes intentarlo nuevamente o elegir Bold.');
        },
        onError: function (err) {
          if (statusBox) statusBox.style.display = 'none';
          const alertBox = document.getElementById('boldCheckoutAlert');
          if (!alertBox || alertBox.style.display === 'none') {
            console.error('Error en flujo PayPal:', err);
            showCheckoutAlert('Ocurrió un inconveniente al conectar con PayPal. Intenta de nuevo.');
          }
        }
      }).render('#paypalButtonsMount');

      paypalButtonsRendered = true;
    } catch (err) {
      mount.innerHTML = '';
      showCheckoutAlert(err.message || 'No se pudo cargar PayPal en este momento.');
    }
  }

  window.setCheckoutGateway = function (gateway) {
    if (gateway === 'western') {
      currentGateway = 'western';
    } else if (gateway === 'paypal' && paypalConfig.enabled) {
      currentGateway = 'paypal';
    } else {
      currentGateway = 'bold';
    }

    document.querySelectorAll('.checkout-gateway-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-gateway') === currentGateway);
    });

    const boldStack = document.getElementById('boldActionsStack');
    const paypalArea = document.getElementById('paypalCheckoutArea');
    const westernArea = document.getElementById('westernUnionCheckoutArea');

    if (currentGateway === 'paypal') {
      if (currentCurrency !== 'USD') {
        currentCurrency = 'USD';
        document.querySelectorAll('.bold-cur-btn').forEach(btn => {
          btn.classList.toggle('active', btn.getAttribute('data-cur') === 'USD');
        });
        updatePriceDisplay();
      }
      if (boldStack) boldStack.style.display = 'none';
      if (paypalArea) paypalArea.style.display = 'block';
      if (westernArea) westernArea.style.display = 'none';
      renderPayPalButtonsIfNeeded();
    } else if (currentGateway === 'western') {
      if (boldStack) boldStack.style.display = 'none';
      if (paypalArea) paypalArea.style.display = 'none';
      if (westernArea) westernArea.style.display = 'block';
      updatePriceDisplay();
    } else {
      if (boldStack) boldStack.style.display = 'flex';
      if (paypalArea) paypalArea.style.display = 'none';
      if (westernArea) westernArea.style.display = 'none';
    }
  };

  window.sendWesternUnionReceipt = function (channel) {
    if (!currentProduct) return;
    const config = window.BOLD_CONFIG || {};
    const name = document.getElementById('boldCustomerName')?.value.trim() || '(Tu nombre)';
    const email = document.getElementById('boldCustomerEmail')?.value.trim() || '(Tu correo)';
    const phone = document.getElementById('boldCustomerPhone')?.value.trim() || '(Tu WhatsApp)';
    const amountText = `${formatUSD(currentProduct.priceUSD)} / ${formatCOP(currentProduct.priceCOP)}`;

    const message =
      `Hola Catalina, acabo de realizar / voy a enviar mi pago por Western Union:\n\n` +
      `• Servicio: ${currentProduct.name}\n` +
      `• Valor: ${amountText}\n` +
      `• Destinatario: Aura Catalina Arango Rivera (Cédula 1017169286 · Medellín, Antioquia, Colombia)\n` +
      `• Mi Nombre: ${name}\n` +
      `• Mi Correo: ${email}\n` +
      `• Mi WhatsApp: ${phone}\n` +
      `• Número MTCN / Comprobante: [adjunto o escribo aquí]\n\n` +
      `Por favor confirmar mi pago y activar mi acceso. ¡Muchas gracias!`;

    if (channel === 'email') {
      const contactEmail = config.contactEmail || 'trascedamosjuntos89@gmail.com';
      const subject = `Comprobante Western Union · ${currentProduct.shortName || currentProduct.name}`;
      window.location.href = `mailto:${encodeURIComponent(contactEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
      return;
    }

    const waPhone = config.whatsappNumber || '573143385095';
    const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
    const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = waUrl;
    } else {
      window.open(waUrl, '_blank');
    }
  };

  function updatePriceDisplay() {
    if (!currentProduct) return;
    const priceVal = document.getElementById('boldPriceValue');
    const priceSec = document.getElementById('boldPriceSecondary');
    const wuAmt = document.getElementById('wuAmountDisplay');

    if (currentCurrency === 'COP') {
      priceVal.textContent = formatCOP(currentProduct.priceCOP);
      priceSec.textContent = `(${formatUSD(currentProduct.priceUSD)})`;
    } else {
      priceVal.textContent = formatUSD(currentProduct.priceUSD);
      priceSec.textContent = `(${formatCOP(currentProduct.priceCOP)})`;
    }
    if (wuAmt) {
      wuAmt.textContent = `${formatUSD(currentProduct.priceUSD)} (${formatCOP(currentProduct.priceCOP)})`;
    }
  }

  // Procesar Checkout con Bold
  window.handleBoldSubmit = async function (e) {
    e.preventDefault();
    if (!currentProduct) return;

    const btn = document.getElementById('boldSubmitBtn');
    const originalText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined" style="animation: spin 1s infinite linear;">sync</span><span>Conectando pasarela de pago...</span>`;

    const name = document.getElementById('boldCustomerName').value.trim();
    const email = document.getElementById('boldCustomerEmail').value.trim();
    const phone = document.getElementById('boldCustomerPhone').value.trim();
    const password = document.getElementById('boldCustomerPassword')?.value || '';
    const amount = currentCurrency === 'COP' ? currentProduct.priceCOP : currentProduct.priceUSD;

    const alertBox = document.getElementById('boldCheckoutAlert');
    if (alertBox) {
      alertBox.style.display = 'none';
      alertBox.innerHTML = '';
    }

    const payload = {
      serviceId: currentProduct.id,
      serviceName: currentProduct.name,
      amount: Math.round(amount),
      currency: currentCurrency,
      customerName: name,
      customerEmail: email,
      customerPhone: phone,
      customerPassword: password
    };

    const userToken = localStorage.getItem('cata_user_token') || sessionStorage.getItem('cata_user_token') || '';
    const reqHeaders = { 'Content-Type': 'application/json' };
    if (userToken) {
      reqHeaders['Authorization'] = 'Bearer ' + userToken;
    }

    let orderData = null;
    let httpStatus = 0;

    try {
      const res = await fetch('/api/bold-checkout', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify(payload)
      });
      httpStatus = res.status;
      orderData = await res.json().catch(() => null);
    } catch (err) {
      console.warn('Servidor de pago seguro no disponible:', err);
    }

    if (orderData && !orderData.ok && httpStatus >= 400 && httpStatus < 500) {
      if (alertBox) {
        alertBox.style.display = 'block';
        alertBox.textContent = orderData.error || 'Verifica tus datos para continuar.';
        if (orderData.requiresUpgrade && orderData.upgradeProductId) {
          const upBtn = document.createElement('button');
          upBtn.type = 'button';
          upBtn.className = 'btn btn-primary';
          upBtn.style.cssText = 'margin-top: 0.75rem; width: 100%; font-size: 0.85rem;';
          upBtn.textContent = 'Continuar con el Plan Mensual ($55 USD / mes)';
          upBtn.onclick = function () {
            window.openBoldCheckout(orderData.upgradeProductId, currentCurrency);
          };
          alertBox.appendChild(document.createElement('br'));
          alertBox.appendChild(upBtn);
        }
      }
      btn.disabled = false;
      btn.innerHTML = originalText;
      return;
    }

    if (orderData && orderData.userToken) {
      localStorage.setItem('cata_user_token', orderData.userToken);
      localStorage.setItem('cata_user_email', email.toLowerCase());
      localStorage.setItem('cata_user_name', name);
    }

    // 2. Si no hubo respuesta serverless, derivar a atención directa sin exponer credenciales
    if (!orderData || !orderData.integritySignature) {
      window.payViaWhatsApp();
      btn.disabled = false;
      btn.innerHTML = originalText;
      return;
    }

    try {
      // 3. Abrir la pasarela de pagos oficial de Bold
      launchBoldNativeCheckout(orderData);
    } catch (err) {
      console.error('Error lanzando checkout de Bold:', err);
      showSuccessOrFallbackNotice(payload);
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
  };

  // Lanzar el checkout oficial de Bold
  function launchBoldNativeCheckout(orderData) {
    const redirectionUrl = window.BOLD_CONFIG.redirectionUrl + 
      `?orderId=${encodeURIComponent(orderData.orderId)}` +
      `&servicio=${encodeURIComponent(orderData.description)}` +
      `&monto=${encodeURIComponent(orderData.amount)}` +
      `&moneda=${encodeURIComponent(orderData.currency)}` +
      `&nombre=${encodeURIComponent(orderData.customer?.name || '')}`;

    // Si la librería de Bold expone el constructor BoldCheckout:
    if (typeof window.BoldCheckout !== 'undefined') {
      try {
        const checkout = new window.BoldCheckout({
          orderId: orderData.orderId,
          currency: orderData.currency,
          amount: String(orderData.amount),
          apiKey: orderData.apiKey,
          integritySignature: orderData.integritySignature,
          description: orderData.description,
          redirectionUrl: redirectionUrl
        });
        
        window.closeBoldCheckout();
        checkout.open();
        return;
      } catch (err) {
        console.warn('Constructor BoldCheckout falló, recurriendo al botón embebido:', err);
      }
    }

    // Modal / botón inyectado con los atributos de datos oficiales de Bold
    const existingScript = document.getElementById('boldDynamicScript');
    if (existingScript) existingScript.remove();

    const script = document.createElement('script');
    script.id = 'boldDynamicScript';
    script.src = 'https://checkout.bold.co/library/boldPaymentButton.js';
    script.setAttribute('data-bold-button', 'dark-L');
    script.setAttribute('data-api-key', orderData.apiKey);
    script.setAttribute('data-order-id', orderData.orderId);
    script.setAttribute('data-amount', String(orderData.amount));
    script.setAttribute('data-currency', orderData.currency);
    script.setAttribute('data-description', orderData.description);
    script.setAttribute('data-integrity-signature', orderData.integritySignature);
    script.setAttribute('data-redirection-url', redirectionUrl);

    // Guardar en sessionStorage para consulta en confirmación
    sessionStorage.setItem('cata_last_order', JSON.stringify({
      orderId: orderData.orderId,
      serviceName: orderData.description,
      amount: orderData.amount,
      currency: orderData.currency,
      customerName: orderData.customer?.name || '',
      date: new Date().toISOString()
    }));

    document.body.appendChild(script);

    // Si el script de Bold carga un disparador automático:
    setTimeout(() => {
      const boldBtn = document.querySelector('.bold-btn, [data-bold-button]');
      if (boldBtn) {
        boldBtn.click();
      }
    }, 600);
  }

  // Notificación de confirmación guiada con WhatsApp
  function showSuccessOrFallbackNotice(payload) {
    const config = window.BOLD_CONFIG;
    const msg = encodeURIComponent(
      `¡Hola Cata! Acabo de iniciar mi reserva en tu web:\n\n` +
      `🌿 *Servicio:* ${payload.serviceName}\n` +
      `💰 *Monto:* ${payload.currency === 'COP' ? formatCOP(payload.amount) : formatUSD(payload.amount)}\n` +
      `👤 *Nombre:* ${payload.customerName}\n` +
      `✉️ *Correo:* ${payload.customerEmail}\n` +
      `📱 *WhatsApp:* ${payload.customerPhone}\n\n` +
      `Deseo coordinar el pago para agendar mi espacio.`
    );

    const waUrl = `https://wa.me/${config.whatsappNumber}?text=${msg}`;
    
    // Guardar en sessionStorage para la página de confirmación
    sessionStorage.setItem('cata_last_order', JSON.stringify({
      ...payload,
      date: new Date().toISOString()
    }));

    // Redirigir a página de confirmación
    window.location.href = `/pago-confirmado?servicio=${encodeURIComponent(payload.serviceName)}&monto=${payload.amount}&moneda=${payload.currency}&nombre=${encodeURIComponent(payload.customerName)}`;
  }

  // Contacto directo por WhatsApp con mensaje formal organizado (+57 314 338 5095)
  window.payViaWhatsApp = function () {
    if (!currentProduct) return;
    const name = document.getElementById('boldCustomerName')?.value.trim() || '';
    const config = window.BOLD_CONFIG;
    const waUrl = (config && typeof config.getWhatsAppUrl === 'function')
      ? config.getWhatsAppUrl(currentProduct.id, name)
      : `https://wa.me/573143385095?text=${encodeURIComponent(`Hola Cata, un cordial saludo. Estoy interesado/a en coordinar el pago de: *${currentProduct.name}*. ¿Me podrías indicar los medios de pago disponibles y los pasos a seguir para agendar mi espacio? Muchas gracias.`)}`;

    const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = waUrl;
    } else {
      window.open(waUrl, '_blank');
    }
  };

  // Apertura directa por ID de producto desde cualquier tarjeta o enlace
  window.payViaWhatsAppDirect = function (productId) {
    const config = window.BOLD_CONFIG;
    const waUrl = (config && typeof config.getWhatsAppUrl === 'function')
      ? config.getWhatsAppUrl(productId)
      : `https://wa.me/573143385095`;

    const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = waUrl;
    } else {
      window.open(waUrl, '_blank');
    }
  };

  // Inicializar al cargar el DOM
  document.addEventListener('DOMContentLoaded', function () {
    createCheckoutModal();
    initPayPalConfigIfNeeded();

    // Enlazar botones que tengan data-bold-product
    document.querySelectorAll('[data-bold-product]').forEach(btn => {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        const prodId = this.getAttribute('data-bold-product');
        const cur = this.getAttribute('data-bold-currency') || undefined;
        window.openBoldCheckout(prodId, cur);
      });
    });

    // Cerrar al presionar la tecla ESC
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        window.closeBoldCheckout();
      }
    });
  });

})();

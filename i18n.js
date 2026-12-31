(function () {
  // Keep ru, en and es entries together for new template copy; see test/template-i18n.test.cjs.
  const entries = `
Новый год|New Year|Año Nuevo
Своё количество токенов|Custom token amount|Cantidad personalizada de tokens
Рассчитываем минимальное пополнение…|Calculating minimum top-up…|Calculando recarga mínima…
Минимум временно недоступен. Попробуйте позже.|Minimum temporarily unavailable. Please try again later.|El mínimo no está disponible temporalmente. Inténtalo más tarde.
Без скидки|No discount|Sin descuento
Купить токены|Buy tokens|Comprar tokens
Подарок под ёлку|A Gift Under the Tree|Un regalo bajo el árbol
Именное поздравление от Деда Мороза|Personalized Santa Greeting|Saludo personalizado de Papá Noel
Поздравление от Путина|A Greeting from Putin|Saludo de Putin
ИИ-пародия • не официальное обращение|AI parody • not an official address|Parodia de IA • no es un mensaje oficial
Сократите поздравление до 45 секунд.|Shorten your greeting to 45 seconds.|Acorta la felicitación a 45 segundos.
Проверьте текст поздравления|Check your greeting text|Revisa el texto de la felicitación
Интро не входит в стоимость.|The intro does not affect the price.|La introducción no afecta al precio.
Предыдущее поздравление ещё готовится|Your previous greeting is still in progress|Tu felicitación anterior sigue en preparación
Сборка ролика|Assembling the video|Montando el vídeo
Ожидаем подтверждения генерации|Waiting for generation confirmation|Esperando la confirmación de la generación
Первая генерация 5 секунд — бесплатно|Your first 5-second video is free|Tu primer vídeo de 5 segundos es gratis
Создать бесплатно|Create for free|Crear gratis
Пример короткого текста: С Новым годом!|Short example: Happy New Year!|Ejemplo breve: ¡Feliz año!
Для бесплатного ролика сократите текст. Пример: С Новым годом!|Shorten your greeting for the free video. Example: Happy New Year!|Acorta tu felicitación para el vídeo gratis. Ejemplo: ¡Feliz año!
Проверяем доступность бесплатного запуска…|Checking free video availability…|Comprobando si el vídeo gratis está disponible…
Не удалось проверить бесплатный запуск. Обновите страницу.|Could not check free video availability. Reload the page.|No se pudo comprobar la disponibilidad del vídeo gratis. Recarga la página.
Бесплатное поздравление готовится|Your free video is being prepared|Estamos preparando tu vídeo gratis
Бесплатное поздравление уже использовано|You’ve already used your free video|Ya has usado tu vídeo gratis
Для новых заказов действует обычная цена.|New orders use the standard price.|Los pedidos nuevos tienen el precio habitual.
Бесплатный запуск уже использован или выполняется|Your free video has already been used or is in progress|Tu vídeo gratis ya se usó o está en curso
Бесплатный запуск доступен только на 5 секунд|The free video is available for 5-second greetings only|El vídeo gratis solo está disponible para felicitaciones de 5 segundos
Доступна бесплатная генерация. Проверьте стоимость и нажмите «Создать» ещё раз.|A free video is available. Review the price and select Create again.|Hay un vídeo gratis disponible. Revisa el precio y pulsa Crear de nuevo.
Бесплатное поздравление поставлено в очередь|Your free greeting is queued|Tu felicitación gratis está en cola
Именное новогоднее видеопоздравление. Введите имя ребёнка и свой текст.|A personalized New Year video greeting with your child's name and message.|Un saludo de Año Nuevo en vídeo con el nombre de tu hijo y tu mensaje.
Дед Мороз или Санта тайно оставит ваш подарок под ёлкой. 15 секунд волшебства в вашей комнате.|Ded Moroz or Santa secretly leaves your gift under the tree. Fifteen seconds of magic in your own room.|Ded Moroz o Papá Noel deja tu regalo en secreto bajo el árbol. Quince segundos de magia en tu propia habitación.
Повторите энергичный танец вдвоём на большой сцене.|Recreate an energetic dance duet on a big stage.|Recrea un dúo de baile lleno de energía en un gran escenario.
Запишите студийный рэп-перформанс со своими героями.|Create a studio rap performance starring your own characters.|Crea una actuación de rap en el estudio con tus propios protagonistas.
Станьте главным героем звёздной вечеринки.|Be the star of a celebrity party.|Conviértete en la estrella de una fiesta de famosos.
Станьте героями драматичной истории о любви и зомби.|Star in a dramatic story about love and zombies.|Protagoniza una historia dramática de amor y zombis.
Замените четырёх героев ролика своими фотографиями.|Replace the four characters in the clip with your own photos.|Sustituye a los cuatro protagonistas del vídeo con tus propias fotos.
Замените героев трендового танца фотографиями двух людей и питомца.|Recreate a trending dance with photos of two people and a pet.|Recrea un baile viral con fotos de dos personas y una mascota.
Введите имя ребёнка|Enter the child's name|Introduce el nombre del niño o la niña
Введите текст поздравления|Enter your greeting|Escribe tu felicitación
Например, Маша|For example, Emily|Por ejemplo, Lucía
С Новым годом! Пусть сбудутся твои мечты!|Happy New Year! May all your dreams come true!|¡Feliz Año Nuevo! ¡Que se cumplan tus sueños!
Расчётная длительность|Estimated duration|Duración estimada
Введите имя и текст поздравления.|Enter a name and a greeting.|Introduce un nombre y una felicitación.
Введите корректное имя и поздравление|Enter a valid name and greeting|Introduce un nombre y una felicitación válidos
Фото не нужно — образ Деда Мороза уже готов.|No photo needed. Santa is already in the video.|No hace falta subir fotos. Papá Noel ya aparece en el vídeo.
Фотографии не требуются|No photos needed|No hacen falta fotos
Для детского поздравления используйте доброжелательный праздничный текст.|Use a friendly holiday message for the child's greeting.|Usa un mensaje festivo y amable para la felicitación infantil.
Выберите персонажа|Choose your character|Elige tu personaje
Славянский Дед Мороз|Slavic Ded Moroz|Ded Moroz eslavo
Санта Клаус|Santa Claus|Papá Noel
Персонаж уже добавлен. Загрузите комнату и от 1 до 5 подарков.|The character is included. Upload the room and 1–5 gifts.|El personaje ya está incluido. Sube la habitación y de 1 a 5 regalos.
Подарки — от 1 до 5 фото в порядке доставки|Gifts — 1 to 5 photos in delivery order|Regalos — de 1 a 5 fotos en orden de entrega
Добавьте фото комнаты и 1–5 подарков|Add a room photo and 1–5 gifts|Añade una foto de la habitación y de 1 a 5 regalos
Добавьте фото комнаты и от 1 до 5 фото подарков|Add a room photo and 1 to 5 gift photos|Añade una foto de la habitación y de 1 a 5 fotos de regalos
Движение камеры|Camera movement|Movimiento de cámara
Статично|Static|Estática
Скрытая съёмка с рук|Secret handheld filming|Grabación discreta a mano
15 секунд. Формат видео — по фото комнаты.|15 seconds. Video orientation follows your room photo.|15 segundos. El formato sigue la foto de la habitación.
По фото комнаты|From room photo|Según la foto de la habitación
Комната с ёлкой — стартовый кадр|Room with a Christmas tree — opening frame|Habitación con árbol — primer fotograma
Подарок — фото предмета или упаковки|Gift — photo of the item or packaging|Regalo — foto del objeto o su embalaje
Основное|Workspace|Espacio de trabajo
Настройки|Settings|Ajustes
Режим|Mode|Modo
Текст|Text|Texto
Изображение|Image|Imagen
Монтаж|Edit|Edición
Продолжение|Extend|Extender
Видео · до 45 секунд суммарно|Video · 45 seconds total max|Vídeo · 45 segundos en total
Аудио · до 10 файлов|Audio · up to 10 files|Audio · hasta 10 archivos
Положение кадра|Frame position|Posición del fotograma
Первый кадр|First frame|Primer fotograma
Последний кадр|Last frame|Último fotograma
Перенос движения|Motion transfer|Transferencia de movimiento
Замена объекта|Object swap|Cambio de objeto
Стилизация|Restyle|Estilización
Материалы|Media|Archivos
Главная|Home|Inicio
Шаблоны|Templates|Plantillas
Создать|Create|Crear
История|History|Historial
Профиль|Profile|Perfil
Настройки аналитики|Analytics settings|Ajustes de análisis
Политика конфиденциальности|Privacy policy|Política de privacidad
Конфиденциальность|Privacy|Privacidad
Веб-версия|Web version|Versión web
Открыть Redaktop ai в браузере|Open REDAKTOP in the browser|Abrir REDAKTOP en el navegador
Назад|Back|Atrás
Язык|Language|Idioma
Гость|Guest|Invitado
Пользователь|User|Usuario
Не удалось загрузить профиль. Попробуйте ещё раз или обратитесь в поддержку.|Could not load your profile. Try again or contact support.|No se pudo cargar tu perfil. Inténtalo de nuevo o contacta con soporte.
Отправка писем пока не настроена. Обратитесь в поддержку.|Email delivery is not configured yet. Contact support.|El envío de correos aún no está configurado. Contacta con soporte.
Проверьте адрес электронной почты.|Check your email address.|Comprueba tu dirección de correo electrónico.
Войти|Sign in|Iniciar sesión
Выйти|Sign out|Cerrar sesión
Вход|Sign in|Inicio de sesión
Развернуть на весь экран|Enter full screen|Abrir a pantalla completa
Свернуть приложение|Exit full screen|Salir de pantalla completa
Создавайте по-своему|Create your way|Crea a tu manera
Фото и видео с AI в одном месте|AI photos and videos in one place|Fotos y vídeos con IA en un solo lugar
Выбирайте готовый сценарий или настраивайте генерацию самостоятельно.|Start with a template or create from scratch.|Empieza con una plantilla o crea desde cero.
Выбрать шаблон|Choose a template|Elegir una plantilla
Выберите шаблон|Choose a template|Elige una plantilla
Создать с нуля|Create from scratch|Crear desde cero
По шаблону|Use a template|Usar una plantilla
Готовые стили и движения|Ready-made styles and motion|Estilos y movimientos listos para usar
С нуля|From scratch|Desde cero
Промпт, модель и параметры|Prompt, model and settings|Prompt, modelo y ajustes
Мои работы|My creations|Mis creaciones
Статусы и готовые результаты|Progress and results|Progreso y resultados
Популярное|Popular|Popular
В ТРЕНДЕ|TRENDING|EN TENDENCIA
Все шаблоны|All templates|Todas las plantillas
Прокрутка шаблонов|Browse templates|Explorar plantillas
Предыдущие шаблоны|Previous templates|Plantillas anteriores
Следующие шаблоны|Next templates|Plantillas siguientes
Каталог|Catalog|Catálogo
Выберите сценарий и добавьте свои фотографии.|Choose a template and add your photos.|Elige una plantilla y añade tus fotos.
Все|All|Todas
Видео|Video|Vídeo
Фото|Photo|Foto
Студия|Studio|Estudio
Шаблон|Template|Plantilla
Что создаём|Media type|Tipo de contenido
Промпт|Prompt|Prompt
Опишите сцену, стиль и движение камеры|Describe the scene, style and camera movement|Describe la escena, el estilo y el movimiento de cámara
Модель|Model|Modelo
Формат|Aspect ratio|Relación de aspecto
Качество|Quality|Calidad
Разрешение|Resolution|Resolución
Детализация|Detail|Nivel de detalle
Высокая|High|Alta
Стандартная|Standard|Estándar
Файл|File format|Formato de archivo
Длительность|Duration|Duración
Продолжительность ролика|Video length|Duración del vídeo
сек.|sec.|s
Звук|Audio|Audio
Сгенерировать звук|Generate audio|Generar audio
Модель создаст подходящие речь, музыку и окружение.|Generate speech, music and ambient sound.|Genera voz, música y sonido ambiental.
Исходное видео|Source video|Vídeo original
Добавьте видео от 4 до 30 секунд|Add a video between 4 and 30 seconds|Añade un vídeo de entre 4 y 30 segundos
MP4, MOV или WEBM · до 200 МБ|MP4, MOV or WEBM · up to 200 MB|MP4, MOV o WEBM · hasta 200 MB
Видео длиннее 30 секунд будет рассчитано и обработано по первым 30 секундам.|Only the first 30 seconds will be processed and billed.|Solo se procesarán y cobrarán los primeros 30 segundos.
Референсы|References|Referencias
Сбросить|Reset|Restablecer
По кадрам|Keyframes|Fotogramas
Фото · Видео · Аудио|Image · Video · Audio|Imagen · Vídeo · Audio
Добавьте изображения|Add images|Añade imágenes
JPG, PNG или WEBP|JPG, PNG or WEBP|JPG, PNG o WEBP
Стиль Restyle|Restyle preset|Estilo de Restyle
Загружаем стили...|Loading styles…|Cargando estilos…
Стоимость генерации|Generation cost|Coste de generación
Добавьте видео|Add a video|Añade un vídeo
Цена зависит от длительности и разрешения.|The cost depends on duration and resolution.|El coste depende de la duración y la resolución.
Персонажи|Characters|Personajes
Не заменять охранника|Keep the original guard|Mantener al guardia original
Оставим охранника из оригинального видео — понадобится только фото исполнителя.|Keep the original guard and upload only the performer's photo.|Conserva al guardia original y sube solo la foto del artista.
Вариант видео|Video orientation|Orientación del vídeo
Формат видео|Video orientation|Orientación del vídeo
Горизонтальный|Landscape|Horizontal
Вертикальный|Portrait|Vertical
Ваши фотографии|Your photos|Tus fotos
Как получить идеальное видео?|How do I get the best video?|¿Cómo consigo el mejor vídeo?
Как получить идеальное видео|Get the best video|Consigue el mejor vídeo
Порядок фотографий важен|Upload photos in the order shown|Sube las fotos en el orden indicado
Дополнительно|Options|Opciones
Переодеть в рэп-одежду|Switch to hip-hop outfits|Cambiar a ropa hip-hop
Добавим каждому герою уникальный образ и украшения.|Give each character a distinct outfit and accessories.|Dale a cada personaje un atuendo y accesorios propios.
Качество видео|Video quality|Calidad del vídeo
Стоимость|Cost|Coste
Сгенерировать|Generate|Generar
Перед списанием сервер ещё раз проверит параметры и точную стоимость.|Settings and the final cost are checked before charging.|Los ajustes y el importe final se comprueban antes del cobro.
Полное видео шаблона|Full template video|Vídeo completo de la plantilla
Смотреть полное видео|Watch the full video|Ver vídeo completo
Смотреть полностью|Watch full video|Ver vídeo completo
Нажмите на видео, чтобы посмотреть весь ролик|Select the video to watch the full clip|Selecciona el vídeo para ver el clip completo
Ваши генерации|Your creations|Tus creaciones
Все заказы и готовые результаты.|Your orders and completed results.|Tus pedidos y resultados.
Обновить|Refresh|Actualizar
Аккаунт|Account|Cuenta
Telegram не подключён|Telegram is not connected|Telegram no está conectado
Веб-аккаунт не подключён|You are signed out|No has iniciado sesión
Баланс|Balance|Saldo
Пополнить|Top up|Recargar
Поддержка|Support|Ayuda
Пополнение|Top up|Recarga
Пополнение баланса|Top up balance|Recarga de saldo
Пополнить баланс|Top up balance|Recargar saldo
Пакеты токенов|Token packs|Paquetes de tokens
Чем больше пакет, тем ниже стоимость токена.|Larger packs cost less per token.|Cuanto más grande el paquete, menos cuesta cada token.
Тектоник|Tecktonik|Tecktonik
Рэп в студии|Studio Rap|Rap en el estudio
Попстар|Pop Star|Estrella del pop
Зомби драма|Zombie Drama|Drama zombi
Рэп в машине|Car Rap|Rap en el coche
Танец с собачкой|Dance with a Dog|Baile con un perro
Человек слева|Person on the left|Persona de la izquierda
Человек справа|Person on the right|Persona de la derecha
Человек слева спереди|Front left|Delante a la izquierda
Человек справа спереди|Front right|Delante a la derecha
Человек слева сзади|Back left|Detrás a la izquierda
Человек справа сзади|Back right|Detrás a la derecha
Исполнитель|Performer|Artista
Охранник|Security guard|Guardia de seguridad
Мужчина|Man|Hombre
Девушка|Woman|Mujer
Питомец|Pet|Mascota
Главный герой|Main character|Personaje principal
Низкое|Low|Baja
Среднее|Medium|Media
Авто|Auto|Automático
Seedance 2.0 · Референсы|Seedance 2.0 · Reference to Video|Seedance 2.0 · Vídeo con referencias
Seedance 2.5 · По тексту|Seedance 2.5 · Text to Video|Seedance 2.5 · De texto a vídeo
Seedance 2.5 · Из изображения|Seedance 2.5 · Image to Video|Seedance 2.5 · De imagen a vídeo
Seedance 2.5 · Референсы|Seedance 2.5 · Reference to Video|Seedance 2.5 · Vídeo con referencias
Seedance 2.5 · Редактирование|Seedance 2.5 · Video Edit|Seedance 2.5 · Edición de vídeo
Создаёт ролик по изображениям или видео-референсу.|Create a clip using image or video references.|Crea un clip con imágenes o vídeos de referencia.
Оживляет первый кадр; второе изображение можно использовать как финальный кадр.|Animate the first frame and optionally add a final frame.|Anima el primer fotograma y añade uno final si lo deseas.
Редактирует исходное видео по промпту и дополнительным изображениям.|Edit the source video using a prompt and optional images.|Edita el vídeo original con un prompt e imágenes opcionales.
Переносит движение и композицию исходного видео на ваших персонажей или локации.|Apply the source video's motion and composition to your characters or locations.|Aplica el movimiento y la composición del vídeo original a tus personajes o lugares.
Заменяет персонажей, товары или одежду в исходном видео.|Replace characters, products or clothes in the source video.|Sustituye personajes, productos o ropa en el vídeo original.
Меняет визуальный стиль видео, сохраняя движение, монтаж и исходный звук.|Change the visual style while keeping the motion, editing and original audio.|Cambia el estilo visual y conserva el movimiento, el montaje y el audio original.
В очереди|Queued|En cola
Создаётся|Generating|Generando
Создаётся видео|Generating video|Generando vídeo
Готово к оплате|Ready for payment|Listo para pagar
Оплачено|Paid|Pagado
Готово|Complete|Completado
Ошибка|Failed|Error
Нужна подписка|Subscription required|Suscripción requerida
токен|token|token
токена|tokens|tokens
токенов|tokens|tokens
от|from|desde
Здесь скоро появятся шаблоны|Templates are coming soon|Pronto habrá plantillas
Пополнить и создать|Top up and create|Recargar y crear
Опишите изображение, стиль, свет и композицию|Describe the image, style, lighting and composition|Describe la imagen, el estilo, la iluminación y la composición
Опишите, что должно произойти в видео|Describe what should happen in the video|Describe lo que debe ocurrir en el vídeo
Необязательно: уточните сцену, движение и желаемые изменения|Optional: describe the scene, motion and desired changes|Opcional: describe la escena, el movimiento y los cambios
Первый и финальный кадр|First and last frames|Primer y último fotograma
Дополнительные референсы|Additional references|Referencias adicionales
Изображения-референсы|Reference images|Imágenes de referencia
Войдите в аккаунт|Sign in to your account|Inicia sesión en tu cuenta
Стили недоступны|No styles available|No hay estilos disponibles
Не удалось загрузить стили|Could not load styles|No se pudieron cargar los estilos
Не удалось загрузить стили Restyle|Could not load Restyle presets|No se pudieron cargar los estilos de Restyle
Стиль будет применён ко всему видео|The style is applied to the entire video|El estilo se aplica a todo el vídeo
Добавьте исходное видео|Add the source video|Añade el vídeo original
Добавьте видео-референс (необязательно)|Add a reference video (optional)|Añade un vídeo de referencia (opcional)
Видео длиннее 30 секунд будет обработано по первым 30 секундам.|Only the first 30 seconds will be processed.|Solo se procesarán los primeros 30 segundos.
Удалить видео|Remove video|Eliminar vídeo
Не удалось прочитать видео|Could not read the video|No se pudo leer el vídeo
Видео должно быть не больше 200 МБ|The video must be under 200 MB|El vídeo no puede superar los 200 MB
Видео должно длиться не менее 4 секунд|The video must be at least 4 seconds long|El vídeo debe durar al menos 4 segundos
Каждое изображение должно быть не больше 64 МБ|Each image must be under 64 MB|Cada imagen puede tener hasta 64 MB
Расчёт при запуске|Calculated when you generate|Se calcula al generar
Фото-модель будет подключена следующим этапом|This photo model isn't available yet|Este modelo de fotos aún no está disponible
Добавьте изображение или видео-референс|Add a reference image or video|Añade una imagen o un vídeo de referencia
Добавьте промпт|Enter a prompt|Introduce un prompt
Выберите стиль Restyle|Choose a Restyle preset|Elige un estilo de Restyle
Загружаем материалы...|Uploading files…|Subiendo archivos…
Проверяем цену...|Checking the price…|Comprobando el precio…
Не удалось запустить генерацию|Could not start generation|No se pudo iniciar la generación
Все фотографии готовы|All photos are ready|Todas las fotos están listas
Добавьте недостающие фотографии|Add the remaining photos|Añade las fotos que faltan
Модуль загрузки видео не загрузился|The upload module could not load|No se pudo cargar el módulo de subida
Сессия истекла. Войдите снова.|Your session expired. Sign in again.|Tu sesión ha caducado. Vuelve a iniciarla.
Загружаем фото...|Uploading photos…|Subiendo fotos…
Создаём заказ...|Creating order…|Creando pedido…
Не удалось создать заказ|Could not create the order|No se pudo crear el pedido
Видео REDAKTOP|REDAKTOP video|Vídeo de REDAKTOP
Видео по шаблону|Template video|Vídeo de plantilla
Видео, созданное с нуля|Video created from scratch|Vídeo creado desde cero
Превью заказа|Order preview|Vista previa del pedido
Здесь появятся ваши работы|Your creations will appear here|Tus creaciones aparecerán aquí
Создайте первую генерацию по шаблону.|Create your first video with a template.|Crea tu primer vídeo con una plantilla.
Смотреть|Watch|Ver
Скачать|Download|Descargar
Готовый результат|Your completed video|Tu vídeo terminado
Видео доступно без водяного знака и ограничений просмотра.|The video has no watermark or playback restrictions.|El vídeo no tiene marca de agua ni restricciones de reproducción.
Скачать видео|Download video|Descargar vídeo
Подготавливаем...|Preparing…|Preparando…
Скачивание видео началось|Video download started|Se inició la descarga del vídeo
Не удалось скачать видео|Could not download the video|No se pudo descargar el vídeo
Загружаем историю|Loading history|Cargando historial
Не удалось загрузить историю|Could not load history|No se pudo cargar el historial
Попробуйте ещё раз|Try again|Inténtalo de nuevo
Лучшее предложение|Best value|Mejor oferta
Вход через Telegram выполнен|Signed in with Telegram|Has iniciado sesión con Telegram
Не удалось войти через Telegram|Could not sign in with Telegram|No se pudo iniciar sesión con Telegram
Войти через Telegram|Sign in with Telegram|Iniciar sesión con Telegram
Продолжить с Яндекс ID|Continue with Yandex ID|Continuar con Yandex ID
Продолжить с VK ID|Continue with VK ID|Continuar con VK ID
Нет подключения к интернету. Проверьте соединение и попробуйте ещё раз.|No internet connection. Check your connection and try again.|Sin conexión a internet. Comprueba tu conexión e inténtalo de nuevo.
Не удалось открыть вход. Попробуйте ещё раз.|Could not open sign-in. Try again.|No se pudo abrir el inicio de sesión. Inténtalo de nuevo.
Баланс, покупки и история будут доступны и в Mini App, и в браузере.|Use the same balance, purchases and history in the Mini App and your browser.|Usa el mismo saldo, compras e historial en la Mini App y en tu navegador.
REDAKTOP не получает ваш пароль от Telegram.|REDAKTOP does not receive your Telegram password.|REDAKTOP no recibe tu contraseña de Telegram.
Redaktop ai в браузере|REDAKTOP in your browser|REDAKTOP en tu navegador
Откройте эту защищённую ссылку: баланс и история появятся в браузере автоматически.|Open this secure link to access your balance and history in the browser.|Abre este enlace seguro para acceder a tu saldo e historial en el navegador.
Открыть в браузере|Open in browser|Abrir en el navegador
Скопировать ссылку|Copy link|Copiar enlace
Защищённая ссылка скопирована|Secure link copied|Enlace seguro copiado
Не удалось подготовить вход в браузере|Could not prepare browser sign-in|No se pudo preparar el acceso en el navegador
Недостаточно токенов|Not enough tokens|No tienes suficientes tokens
Пополните баланс|Top up your balance|Recarga tu saldo
Для этой генерации нужно|This generation requires|Esta generación requiere
. Сейчас на балансе|. Your current balance is|. Tu saldo actual es
Все пакеты|All packs|Todos los paquetes
Памятка|Photo guide|Guía de fotos
Наилучший результат даёт фото в ракурсе 3/4:|Use a three-quarter view for best results:|Usa un ángulo de tres cuartos para obtener el mejor resultado:
лицо слегка повернуто к камере, при этом хорошо видны оба глаза и черты лица.|turn the face slightly so both eyes and facial features are visible.|gira un poco la cara para que se vean ambos ojos y los rasgos faciales.
Лучше|Recommended|Recomendado
Пример портрета в ракурсе три четверти|Example of a three-quarter portrait|Ejemplo de un retrato en tres cuartos
Один человек в кадре|One person in the frame|Una persona en el encuadre
Хуже|Avoid|Evita
Волосы закрывают лицо|Hair covering the face|Pelo que cubre la cara
Человек снят слишком далеко|Subject too far away|Persona demasiado lejos
Поверните лицо примерно на 30–45°, не скрывая второй глаз.|Turn your face about 30–45°, keeping both eyes visible.|Gira la cara unos 30–45° y deja visibles ambos ojos.
Выбирайте чёткое фото без сильного сжатия.|Choose a sharp photo without heavy compression.|Elige una foto nítida sin demasiada compresión.
Лучше дневной или мягкий свет без резких теней.|Use natural or soft light without harsh shadows.|Usa luz natural o suave, sin sombras duras.
Один человек в кадре, без масок и тяжёлых фильтров.|Use one person per photo, without masks or heavy filters.|Usa una persona por foto, sin máscaras ni filtros fuertes.
Понятно|Got it|Entendido
Подтвердите согласие с документами|Confirm that you accept the terms|Confirma que aceptas las condiciones
Создаём ссылку...|Preparing payment link…|Preparando enlace de pago…
Не удалось открыть оплату|Could not open checkout|No se pudo abrir la página de pago
К оплате|Total due|Total a pagar
Оплатить|Pay|Pagar
Цены ориентировочные. Итоговая сумма и валюта подтверждаются на платёжной странице.|Estimated prices. Final amount and currency are confirmed at checkout.|Precios orientativos. El importe y la moneda finales se confirman al pagar.
Курс сейчас недоступен. Итоговая сумма и валюта будут показаны перед оплатой.|Exchange rate unavailable. Your final amount and currency will be shown before payment.|Tipo de cambio no disponible. El importe y la moneda finales se mostrarán antes del pago.
Рассчитываем стоимость. Итоговая сумма и валюта будут показаны перед оплатой.|Calculating price. Your final amount and currency will be shown before payment.|Calculando el precio. El importe y la moneda finales se mostrarán antes del pago.
. После оплаты через Robokassa токены автоматически поступят на баланс.|. Tokens are credited after payment through Robokassa.|. Los tokens se añadirán al saldo tras el pago con Robokassa.
Я согласен с|I accept the|Acepto la
политикой конфиденциальности|privacy policy|política de privacidad
публичной офертой|terms of sale|oferta pública
и|and|y
Вернуться|Go back|Volver
Не удалось выйти. Попробуйте ещё раз.|Could not sign out. Try again.|No se pudo cerrar sesión. Inténtalo de nuevo.
Не удалось загрузить аккаунт|Could not load your account|No se pudo cargar tu cuenta
Создать аккаунт|Create account|Crear cuenta
Уже есть аккаунт? Войдите с паролем.|Already have an account? Sign in with your password.|¿Ya tienes una cuenta? Inicia sesión con tu contraseña.
Код неверный или срок действия истёк. Запросите новый код.|The code is incorrect or expired. Request a new code.|El código es incorrecto o ha caducado. Solicita otro.
Привязать Яндекс ID|Link Yandex ID|Vincular Yandex ID
Подтвердите ранее зарегистрированную почту Яндекса, чтобы история и баланс были общими. Входы через VK и Telegram не изменятся.|Verify your previously registered Yandex email to use one history and balance. VK and Telegram sign-in will not change.|Verifica tu correo de Yandex ya registrado para compartir el historial y saldo. Los accesos con VK y Telegram no cambiarán.
Отправить код|Send code|Enviar código
Подтвердить код и привязать|Verify code and link|Verificar código y vincular
Продолжить отдельно|Continue separately|Continuar por separado
Завершить привязку|Finish linking|Completar vinculación
Укажите ранее подтверждённую почту этого аккаунта Яндекса.|Enter the previously verified email of this Yandex account.|Introduce el correo ya verificado de esta cuenta de Yandex.
Профили уже связаны или содержат данные. Ничего не объединено. Обратитесь в поддержку.|The profiles are already linked or contain data. Nothing was merged. Contact support.|Los perfiles ya están vinculados o contienen datos. No se han fusionado. Contacta con soporte.
Не удалось подтвердить владение этой почтой. Войдите заново.|Could not verify ownership of this email. Sign in again.|No se pudo verificar la titularidad de este correo. Inicia sesión de nuevo.
Время подтверждения истекло. Начните вход через Яндекс ID заново.|Verification expired. Start Yandex ID sign-in again.|La verificación ha caducado. Inicia de nuevo la sesión con Yandex ID.
Не удалось начать подтверждение. Попробуйте ещё раз.|Could not start verification. Try again.|No se pudo iniciar la verificación. Inténtalo de nuevo.
Не удалось завершить привязку. Попробуйте ещё раз.|Could not finish linking. Try again.|No se pudo completar la vinculación. Inténtalo de nuevo.
Не удалось войти через Яндекс ID. Попробуйте ещё раз.|Could not sign in with Yandex ID. Try again.|No se pudo iniciar sesión con Yandex ID. Inténtalo de nuevo.
Введите код из письма для привязки Яндекс ID.|Enter the code from your email to link Yandex ID.|Introduce el código de tu correo para vincular Yandex ID.
Яндекс ID привязан к общему профилю. Войдите заново.|Your Yandex ID is linked to the shared profile. Sign in again.|Tu Yandex ID se ha vinculado al perfil común. Inicia sesión de nuevo.
Подтвердите почту|Verify your email|Verifica tu correo
Код из письма|Code from your email|Código del correo electrónico
Подтвердите пароль|Repeat password|Repite la contraseña
Показать пароль|Show password|Mostrar contraseña
Скрыть пароль|Hide password|Ocultar contraseña
Код действует 3 минуты с момента отправки.|The code is valid for 3 minutes from when it is sent.|El código es válido durante 3 minutos desde su envío.
С момента запроса прошло 3 минуты. Запросите новый код.|Three minutes have passed since the request. Request a new code.|Han pasado 3 minutos desde la solicitud. Solicita un nuevo código.
Если почта ещё не подтверждена, новый код отправлен. Предыдущий код больше не действует.|If your email is not yet verified, a new code was sent. The previous code is no longer valid.|Si tu correo aún no está verificado, se envió un nuevo código. El código anterior ya no es válido.
Новый код ещё не отправлен. Дождитесь окончания таймера повторной отправки.|A new code has not been sent yet. Wait for the resend timer.|Todavía no se ha enviado un nuevo código. Espera al temporizador de reenvío.
Новый код пока не отправлен. Дождитесь окончания таймера и попробуйте снова.|A new code has not been sent. Wait for the timer and try again.|Todavía no se ha enviado un nuevo código. Espera al temporizador e inténtalo de nuevo.
Введите код из последнего письма. Если вы уже зарегистрированы, войдите с паролем.|Enter the code from the latest email. If you already have an account, sign in with your password.|Introduce el código del último correo. Si ya tienes cuenta, inicia sesión con tu contraseña.
Код неверный или срок действия истёк. Введите код из последнего письма или запросите новый.|The code is incorrect or expired. Enter the code from the latest email or request a new one.|El código es incorrecto o ha caducado. Introduce el del último correo o solicita otro.
Пароли не совпадают.|Passwords do not match.|Las contraseñas no coinciden.
Отправляем код. Как только письмо придёт, введите его.|Sending the code. Enter it as soon as the email arrives.|Enviando el código. Introdúcelo cuando recibas el correo.
Ответ сервера задерживается. Если письмо уже пришло, введите код или запросите новый.|The server response is delayed. If the email has arrived, enter the code or request a new one.|El servidor tarda en responder. Si ya recibiste el correo, introduce el código o solicita otro.
Не удалось отправить код. Проверьте данные и попробуйте ещё раз.|Could not send the code. Check your details and try again.|No se pudo enviar el código. Comprueba los datos e inténtalo de nuevo.
Изменить данные|Edit details|Cambiar datos
Отправляем код…|Sending code…|Enviando código…
Проверяем код…|Verifying code…|Verificando código…
Не удалось проверить код. Проверьте интернет и попробуйте ещё раз.|Could not verify the code. Check your internet connection and try again.|No se pudo verificar el código. Comprueba tu conexión e inténtalo de nuevo.
Не удалось отправить код. Проверьте подключение и попробуйте ещё раз.|Could not send the code. Check your connection and try again.|No se pudo enviar el código. Comprueba tu conexión e inténtalo de nuevo.
Подтвердить код|Verify code|Verificar código
Отправить код повторно|Resend code|Reenviar código
Повторная отправка через минуту|Resend available in a minute|Puedes reenviar en un minuto
Изменить почту|Change email|Cambiar correo
Введите код из письма. Если вы уже зарегистрированы, войдите с паролем.|Enter the code from your email. If you already have an account, sign in with your password.|Introduce el código de tu correo. Si ya tienes una cuenta, inicia sesión con tu contraseña.
Введите код из письма или запросите новый.|Enter the code from your email or request a new one.|Introduce el código de tu correo o solicita otro.
Код неверный или истёк. Проверьте код или запросите новый.|Incorrect or expired code. Check it or request a new one.|Código incorrecto o caducado. Compruébalo o solicita otro.
Подтверждение кодом временно недоступно.|Code verification is temporarily unavailable.|La verificación por código no está disponible temporalmente.
Если почта ещё не подтверждена, мы отправили новый код.|If your email is not yet verified, we sent a new code.|Si aún no has verificado tu correo, te hemos enviado un nuevo código.
Не удалось отправить код. Попробуйте ещё раз позже.|Could not send the code. Try again later.|No se pudo enviar el código. Inténtalo más tarde.
Сбросить пароль|Reset password|Restablecer contraseña
Новый пароль|New password|Nueva contraseña
Электронная почта|Email address|Correo electrónico
Пароль|Password|Contraseña
Отправить ссылку|Send link|Enviar enlace
Сохранить пароль|Save password|Guardar contraseña
Продолжить с Google|Continue with Google|Continuar con Google
Забыли пароль?|Forgot password?|¿Olvidaste la contraseña?
Вернуться ко входу|Back to sign in|Volver al inicio de sesión
Неверная почта или пароль|Incorrect email or password|Correo o contraseña incorrectos
Сначала подтвердите почту|Verify your email first|Verifica primero tu correo
Используйте более надёжный пароль|Use a stronger password|Usa una contraseña más segura
Слишком много попыток. Попробуйте позже.|Too many attempts. Try again later.|Demasiados intentos. Inténtalo más tarde.
Ссылка истекла. Запросите новую.|The link expired. Request a new one.|El enlace ha caducado. Solicita uno nuevo.
Если аккаунт существует, мы отправили ссылку на почту.|If the account exists, we sent a link to its email address.|Si la cuenta existe, enviamos un enlace a su correo.
Подтвердите регистрацию по ссылке из письма.|Check your email to confirm your account.|Revisa tu correo para confirmar tu cuenta.
Пароль обновлён. Войдите с новым паролем.|Password updated. Sign in with your new password.|Contraseña actualizada. Inicia sesión con la nueva contraseña.
Не удалось выполнить запрос. Попробуйте ещё раз.|Something went wrong. Try again.|Ha ocurrido un error. Inténtalo de nuevo.
Не удалось войти через Google.|Could not sign in with Google.|No se pudo iniciar sesión con Google.
Ссылка истекла или вход был отменён.|The link expired or sign-in was cancelled.|El enlace ha caducado o se canceló el inicio de sesión.
Закрыть|Close|Cerrar
`.trim().split("\n").map(line => line.split("|"));

  const messages = new Map(entries.map(([ru, en, es]) => [ru, { en, es }]));
  const patterns = [
    [/^Готово фрагментов: (\d+) из (\d+)$/, (n,max) => `${n} of ${max} clips ready`, (n,max) => `${n} de ${max} fragmentos listos`],
    [/^(\d+)\/(\d+) символов$/, (n,max) => `${n}/${max} characters`, (n,max) => `${n}/${max} caracteres`],
    [/^Введите имя ребёнка, не больше (\d+) символов\.$/, max => `Enter the child's name, up to ${max} characters.`, max => `Introduce el nombre, con un máximo de ${max} caracteres.`],
    [/^Введите текст поздравления: от 1 до (\d+) символов, без ссылок\.$/, max => `Enter a greeting of 1–${max} characters, without links.`, max => `Escribe una felicitación de 1 a ${max} caracteres, sin enlaces.`],
    [/^Поздравление не помещается в (\d+) секунд\. Сократите текст\.$/, max => `This greeting won't fit in ${max} seconds. Shorten it.`, max => `La felicitación no cabe en ${max} segundos. Acorta el texto.`],
    [/^Подарки: (\d+) из (\d+)$/, (n,max) => `Gifts: ${n} of ${max}`, (n,max) => `Regalos: ${n} de ${max}`],
    [/^Подарок (\d+)$/, n => `Gift ${n}`, n => `Regalo ${n}`],
    [/^Отправить новый код через (\d+) с$/, n => `Resend code in ${n}s`, n => `Reenviar código en ${n} s`],
    [/^Осталось примерно (\d+:\d{2})$/, clock => `About ${clock} remaining`, clock => `Quedan unos ${clock}`],
    [/^Добавьте (\d+) (?:фото|фотографии)$/, n => `Add ${n} photo${n === "1" ? "" : "s"}`, n => `Añade ${n} foto${n === "1" ? "" : "s"}`],
    [/^От (\d+) до (\d+) изображений/, (a,b) => `${a}–${b} images`, (a,b) => `De ${a} a ${b} imágenes`],
    [/^До (\d+) изображений, необязательно/, n => `Up to ${n} images (optional)`, n => `Hasta ${n} imágenes (opcional)`],
    [/^Выбрано изображений: (\d+)$/, n => `${n} images selected`, n => `${n} imágenes seleccionadas`],
    [/^Загружено (\d+) из (\d+)$/, (a,b) => `${a} of ${b} uploaded`, (a,b) => `${a} de ${b} subidas`],
    [/^Добавьте ровно (\d+) фото в указанном порядке$/, n => `Add exactly ${n} photos in the order shown`, n => `Añade exactamente ${n} fotos en el orden indicado`],
    [/^Добавьте минимум (\d+) изображение$/, n => `Add at least ${n} image(s)`, n => `Añade al menos ${n} imagen(es)`],
    [/^Можно добавить не более (\d+) изображений$/, n => `Add at most ${n} images`, n => `Añade como máximo ${n} imágenes`],
    [/^Можно добавить только (\d+) фото$/, n => `You can add ${n} more photo(s)`, n => `Puedes añadir ${n} foto(s) más`],
    [/^Удалить фото (\d+)$/, n => `Remove photo ${n}`, n => `Eliminar foto ${n}`],
    [/^Удалить референс (\d+)$/, n => `Remove reference ${n}`, n => `Eliminar referencia ${n}`],
    [/^Референс (\d+)$/, n => `Reference ${n}`, n => `Referencia ${n}`],
    [/^Фото (\d+)$/, n => `Photo ${n}`, n => `Foto ${n}`],
    [/^(\d+)\. (.+)$/, (n, role) => `${n}. ${translate(role)}`, (n, role) => `${n}. ${translate(role)}`],
    [/^Открыть видео (.+)$/, name => `Open video: ${translate(name)}`, name => `Abrir vídeo: ${translate(name)}`],
    [/^Генерация запущена\. Списано (.+)$/, amount => `Generation started. Charged ${translate(amount)}.`, amount => `Generación iniciada. Se descontaron ${translate(amount)}.`],
    [/^Заказ создан\. Списано (.+)$/, amount => `Order created. Charged ${translate(amount)}.`, amount => `Pedido creado. Se descontaron ${translate(amount)}.`],
    [/^Пополнить на (.+)$/, amount => `Buy ${translate(amount)}`, amount => `Comprar ${translate(amount)}`],
    [/^Оплатить (.+)$/, amount => `Pay ${amount}`, amount => `Pagar ${amount}`],
    [/^Минимум: (\d+) токен(?:а|ов)?$/, n => `Minimum: ${n} ${n === "1" ? "token" : "tokens"}`, n => `Mínimo: ${n} ${n === "1" ? "token" : "tokens"}`],
    [/^(\d+) (токен(?:а|ов)?)$/, n => `${n} ${n === "1" ? "token" : "tokens"}`, n => `${n} ${n === "1" ? "token" : "tokens"}`],
  ];

  let language = "ru";
  function translate(source) {
    if (language === "ru" || !source) return source;
    const text = source.trim();
    let result = messages.get(text)?.[language];
    if (!result) {
      for (const [pattern, en, es] of patterns) {
        const match = pattern.exec(text);
        if (match) {
          result = (language === "en" ? en : es)(...match.slice(1));
          if (text.endsWith("· до 64 МБ каждое")) result += language === "en" ? " · up to 64 MB each" : " · hasta 64 MB por imagen";
          break;
        }
      }
    }
    if (!result && /сек\.|Первые 30|первые 30/.test(text)) {
      result = text.replace(/сек\./, language === "en" ? "sec." : "s")
        .replace("В обработку попадут первые 30 секунд.", translate("Видео длиннее 30 секунд будет обработано по первым 30 секундам."));
    }
    if (!result && text.endsWith(" ·")) {
      const base = text.slice(0, -2);
      if (messages.has(base)) result = messages.get(base)[language] + " ·";
    }
    return result ? source.replace(text, () => result) : source;
  }

  const originals = new WeakMap();
  const attributes = ["aria-label", "title", "placeholder", "alt"];
  const excluded = "[data-no-i18n],script,style";

  function localizeValue(node, key, read, write) {
    const current = read();
    if (!current) return;
    let references = originals.get(node);
    if (!references) originals.set(node, references = {});
    const previous = references[key];
    const original = previous?.rendered === current ? previous.original : current;
    const rendered = translate(original);
    references[key] = { original, rendered };
    if (rendered !== current) write(rendered);
  }

  function localize(root) {
    const walk = node => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.closest(excluded)) return;
        for (const attr of attributes) {
          if (node.hasAttribute(attr)) localizeValue(node, attr, () => node.getAttribute(attr), value => node.setAttribute(attr, value));
        }
        node.childNodes.forEach(walk);
      } else if (node.nodeType === Node.TEXT_NODE && !node.parentElement?.closest(excluded)) {
        localizeValue(node, "text", () => node.data, value => { node.data = value; });
      }
    };
    walk(root);
  }

  function init({ fallback, onChange }) {
    const select = document.getElementById("languageSelect");
    try { language = localStorage.getItem("redaktop_language") || fallback; }
    catch { language = fallback; }
    if (!["en", "ru", "es"].includes(language)) language = fallback;
    const refresh = () => {
      document.documentElement.lang = language;
      select.value = language;
      localize(document.body);
      localize(document.head.querySelector("title"));
    };
    select.addEventListener("change", () => {
      language = select.value;
      try { localStorage.setItem("redaktop_language", language); } catch {}
      refresh();
      onChange();
    });
    refresh();
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "childList") record.addedNodes.forEach(localize);
        else localize(record.target);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: attributes });
  }

  window.RedaktopI18n = { init, translate, get language() { return language; } };
})();

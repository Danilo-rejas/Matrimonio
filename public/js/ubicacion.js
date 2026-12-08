// Piezas de la pestaña "Ubicación" que no dependen de la página: detectar el
// apellido de cada invitado (para ordenar de la A a la Z) y dibujar el PDF.

const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => sinTildes(s).toLowerCase().replace(/[^a-zñ]/g, '');

// Nombres de pila frecuentes: sirven para saber si la segunda palabra es un
// segundo nombre ("Juan Carlos Bernal") o ya es el apellido ("Edith Tapia Vargas").
const NOMBRES = new Set(`
  abel adrian adriana agustin alberto alejandra alejandro alfredo alicia alonso alvaro amparo ana andrea andres
  angel angela angelica antonia antonio ariel armando arturo augusto beatriz belen benjamin bernardo brenda bryan
  camila carla carlos carmen carolina cecilia cesar christian clara claudia cristian cristina daniel daniela dario
  david diana diego edgar eduardo elena elias elizabeth emilio enrique ernesto esteban estela esther eugenia eva
  fabian fabiola felipe fernanda fernando francisco gabriel gabriela gerardo gonzalo guadalupe guillermo gustavo
  hector hernan hugo ignacio ines isabel ismael ivan jaime javier jesus jhon joaquin joel john jorge jose josefina
  juan julia juliana julio karen karina laura leonardo lourdes lucia luis luisa macarena manuel marcela marcelo
  marcos margarita maria mariana mario martin mauricio miguel milagros monica nicolas noemi omar oscar pablo
  paola patricia paul paula pedro pilar rafael ramiro ramon raul rene ricardo roberto rodrigo rosa rosario ruben
  samuel sebastian sergio silvia sofia teresa valentina vanessa veronica vicente victor victoria ximena yolanda
`.split(/\s+/).filter(Boolean));

// Palabras que se pegan al apellido que sigue: "de Bernal", "de la Cruz"
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'da', 'do', 'dos', 'van', 'von', 'san', 'santa']);
// "y Flia", "y Sra", "y Hrn"…: acompañantes, no forman parte del apellido
const ACOMPANA = /\s+(y|e|&|\+)\s+(flia|familia|sra|sr|senor|espos|hrn|herm|hij|acomp|novi|pareja|mama|papa|\d).*$/;

// "Marco Antonio Bernal Mendoza" -> "Bernal Mendoza" · "Ramiro Hermosa y Flia" -> "Hermosa"
// "Nieves Salazar de Bernal" -> "Salazar de Bernal" · "Familia Pérez López" -> "Pérez López"
export function apellidoDe(nombre) {
  let base = String(nombre || '').replace(/[.,;]+/g, ' ').replace(/\s+/g, ' ').trim();
  // "Familia Pérez López": todo lo que sigue es apellido
  const familia = base.match(/^(?:familia|flia)\s+(.+)$/i);
  if (familia) return familia[1];
  base = base.replace(/^(sres|sr|sra|srta|dr|dra|lic|ing|don|doña)\s+/i, '');
  const corte = sinTildes(base).toLowerCase().search(ACOMPANA);
  if (corte > 0) base = base.slice(0, corte);
  // "Juan y María Pérez": el apellido está en la última persona
  const partes = base.split(/\s+(?:y|e|&)\s+/i);
  base = partes[partes.length - 1].trim() || base;

  // Se unen las partículas con la palabra que sigue
  const palabras = base.split(' ').filter(Boolean);
  const t = [];
  for (let i = 0; i < palabras.length; i++) {
    let p = palabras[i];
    while (PARTICULAS.has(norm(p.split(' ').pop())) && i + 1 < palabras.length && t.length) p += ' ' + palabras[++i];
    t.push(p);
  }
  if (t.length <= 1) return t[0] || '';

  // Se saltan los nombres de pila; como mucho quedan dos apellidos
  let i = 1;
  while (i < t.length - 1 && NOMBRES.has(norm(t[i]))) i++;
  if (t.length - i > 2) i = t.length - 2;
  return t.slice(i).join(' ');
}

// Letra para agrupar: sin tilde, pero la Ñ es su propia letra
export function letraDe(texto) {
  const c = String(texto || '').trim().charAt(0).toUpperCase();
  if (c === 'Ñ') return c;
  const l = sinTildes(c);
  return /[A-Z]/.test(l) ? l : '#';
}

// Orden alfabético en español (la ñ después de la n, sin importar tildes ni mayúsculas)
export function ordenarPorApellido(filas) {
  const cmp = new Intl.Collator('es', { sensitivity: 'base' }).compare;
  return [...filas].sort((a, b) => cmp(a.apellido, b.apellido) || cmp(a.nombre, b.nombre));
}

// Las fuentes del PDF solo traen el alfabeto latino: se quitan emojis y otros signos
const limpio = (s) => String(s ?? '').replace(/[^ -~¡-ÿ]/g, '').replace(/\s+/g, ' ').trim();

// Dibuja la lista (ya ordenada) en hojas A4. filas: [{ apellido, nombre, personas, mesa }]
// tercera: título de la columna angosta (por defecto la cantidad de personas)
export function crearPdf(JsPDF, { titulo, subtitulo, resumen, filas, tercera = 'Personas' }) {
  const pdf = new JsPDF({ unit: 'mm', format: 'a4' });
  const ANCHO = 210, ALTO = 297, M = 14;
  const COL = [
    { t: 'Apellido', x: M + 2, w: 46 },
    { t: 'Invitado', x: M + 50, w: 72 },
    { t: tercera, x: M + 124, w: 16, centro: true },
    { t: 'Mesa', x: M + 144, w: 36 }
  ];
  const TINTA = [61, 47, 34], MARCA = [156, 74, 50], GRIS = [140, 122, 99], LINEA = [224, 207, 180];
  let y = 0;

  const cabeceraTabla = () => {
    pdf.setFillColor(247, 232, 220);
    pdf.rect(M, y, ANCHO - 2 * M, 7, 'F');
    pdf.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(...MARCA);
    for (const c of COL) {
      pdf.text(c.t.toUpperCase(), c.centro ? c.x + c.w / 2 : c.x, y + 4.8, c.centro ? { align: 'center' } : undefined);
    }
    y += 9.5;
  };
  const paginaNueva = () => { pdf.addPage(); y = M; cabeceraTabla(); };

  // Encabezado de la primera hoja
  pdf.setFont('times', 'italic').setFontSize(24).setTextColor(...MARCA);
  pdf.text(limpio(titulo), ANCHO / 2, M + 8, { align: 'center' });
  pdf.setFont('helvetica', 'normal').setFontSize(11).setTextColor(...TINTA);
  pdf.text(limpio(subtitulo), ANCHO / 2, M + 15, { align: 'center' });
  pdf.setFontSize(9).setTextColor(...GRIS);
  pdf.text(limpio(resumen), ANCHO / 2, M + 20.5, { align: 'center' });
  y = M + 26;
  cabeceraTabla();

  let letra = '';
  for (const f of filas) {
    // { seccion: 'Niños (23)' }: franja con título; las letras vuelven a empezar
    if (f.seccion) {
      if (y + 34 > ALTO - M - 8) paginaNueva(); else y += 5;
      pdf.setFillColor(...MARCA);
      pdf.rect(M, y, ANCHO - 2 * M, 8.5, 'F');
      pdf.setFont('helvetica', 'bold').setFontSize(11).setTextColor(255, 255, 255);
      pdf.text(limpio(f.seccion).toUpperCase(), ANCHO / 2, y + 5.9, { align: 'center' });
      y += 11.5;
      letra = '';
      continue;
    }
    pdf.setFont('helvetica', 'bold').setFontSize(10.5);
    const apellido = pdf.splitTextToSize(limpio(f.apellido) || '-', COL[0].w);
    const mesa = pdf.splitTextToSize(limpio(f.mesa) || '-', COL[3].w);
    pdf.setFont('helvetica', 'normal');
    const nombre = pdf.splitTextToSize(limpio(f.nombre), COL[1].w);
    const alto = Math.max(apellido.length, nombre.length, mesa.length) * 4.4 + 2.2;

    const nueva = letraDe(f.apellido);
    const altoLetra = nueva !== letra ? 8 : 0;
    if (y + altoLetra + alto > ALTO - M - 8) paginaNueva();
    if (nueva !== letra) {
      letra = nueva;
      pdf.setFont('times', 'bold').setFontSize(15).setTextColor(...MARCA);
      pdf.text(letra, M + 2, y + 5.5);
      pdf.setDrawColor(...MARCA).setLineWidth(0.4);
      pdf.line(M + 9, y + 3.8, ANCHO - M, y + 3.8);
      y += 8;
    }

    pdf.setFontSize(10.5).setTextColor(...TINTA);
    pdf.setFont('helvetica', 'bold').text(apellido, COL[0].x, y + 4);
    pdf.setFont('helvetica', 'normal').text(nombre, COL[1].x, y + 4);
    pdf.text(limpio(f.personas), COL[2].x + COL[2].w / 2, y + 4, { align: 'center' });
    pdf.setFont('helvetica', 'bold').text(mesa, COL[3].x, y + 4);
    y += alto;
    pdf.setDrawColor(...LINEA).setLineWidth(0.15);
    pdf.line(M, y - 0.6, ANCHO - M, y - 0.6);
  }

  // Pie con el número de hoja
  const hojas = pdf.getNumberOfPages();
  for (let p = 1; p <= hojas; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS);
    pdf.text(`Página ${p} de ${hojas}`, ANCHO / 2, ALTO - 8, { align: 'center' });
  }
  return pdf;
}

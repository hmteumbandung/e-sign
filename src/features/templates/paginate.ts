/** Membagi halaman hasil docx-preview yang isinya melebihi tinggi kertas (seperti Tata Letak Cetak di Word).
 *  Harus dipanggil pada skala 100% setelah elemen terpasang di dokumen. */
export function paginate(host: HTMLElement) {
  const queue = Array.from(host.querySelectorAll<HTMLElement>('section.tpv'));
  for (let guard = 0; queue.length && guard < 200; guard++) {
    const page = queue.shift()!;
    const body = page.querySelector<HTMLElement>(':scope > article');
    if (!body) continue;
    const css = getComputedStyle(page);
    const footer = page.querySelector<HTMLElement>(':scope > footer');
    const limit = page.getBoundingClientRect().top + parseFloat(css.minHeight) - parseFloat(css.paddingBottom) - (footer?.offsetHeight || 0);
    const over = (el: Element) => el.getBoundingClientRect().bottom > limit + 1;
    const blocks = Array.from(body.children) as HTMLElement[];
    const i = blocks.findIndex(over);
    if (i < 0) continue;

    let moved: Element[] = blocks.slice(i);
    const block = blocks[i];
    if (block.tagName === 'TABLE') { // tabel dipotong per baris
      const rows = Array.from((block as HTMLTableElement).rows);
      const r = rows.findIndex(over);
      if (r > 0) {
        const rest = block.cloneNode(false) as HTMLElement;
        const cols = block.querySelector(':scope > colgroup');
        if (cols) rest.append(cols.cloneNode(true));
        rest.append(...rows.slice(r));
        moved = [rest, ...blocks.slice(i + 1)];
      } else if (i === 0) moved = blocks.slice(1);
    } else if (i === 0) moved = blocks.slice(1); // satu blok lebih tinggi dari halaman: biarkan
    if (!moved.length) continue;

    const next = page.cloneNode(false) as HTMLElement;
    const nextBody = body.cloneNode(false) as HTMLElement;
    const header = page.querySelector(':scope > header');
    if (header) next.append(header.cloneNode(true));
    nextBody.append(...moved);
    next.append(nextBody);
    if (footer) next.append(footer.cloneNode(true));
    page.after(next);
    queue.unshift(next);
  }
}

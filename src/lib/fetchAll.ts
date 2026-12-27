const PAGE = 500;

/** Ambil semua baris bertahap: Supabase membatasi jumlah baris per permintaan (bawaan 1.000). */
export async function fetchAll(query: () => any): Promise<{ data: any[] | null; error: any }> {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const r = await query().range(from, from + PAGE - 1);
    if (r.error) return { data: null, error: r.error };
    rows.push(...(r.data || []));
    if ((r.data || []).length < PAGE) return { data: rows, error: null };
  }
}

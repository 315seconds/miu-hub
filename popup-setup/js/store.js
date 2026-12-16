'use strict';

const popupStore = (() => {
  const sb = window.sb;
  const bucket = () => sb.storage.from('popup-plans');
  const signedUrls = new Map();

  async function waitProfile() {
    for (let i = 0; i < 50 && window.MIU_PROFILE === undefined; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return window.MIU_PROFILE;
  }

  async function request(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  }
  async function canManage() {
    return await request(sb.rpc('is_popup_setup_manager')) === true;
  }

  const columns = { start: 'start_date', end: 'end_date', photos: 'teardown_photos', notified: 'notified_at' };
  function toRow(patch) {
    return Object.fromEntries(Object.entries(patch).map(([key, value]) => [columns[key] || key, value]));
  }
  function fromRow({ start_date, end_date, teardown_photos, notified_at, ...row }) {
    return { ...row, start: start_date, end: end_date, photos: teardown_photos, notified: notified_at,
      floors: row.floors.length ? row.floors : [Popup.floor()] };
  }
  async function load() {
    const [venues, sessions, settings] = await Promise.all([
      request(sb.from('popup_venues').select('*').order('created_at', { ascending: false })),
      request(sb.from('popup_sessions').select('*').order('start_date', { ascending: false })
        .order('created_at', { ascending: false })),
      request(sb.from('popup_settings').select('categories').eq('id', 1).single())
    ]);
    const byId = new Map(venues.map(v => [v.id, { ...v, sessions: [] }]));
    for (const row of sessions) byId.get(row.venue_id)?.sessions.push(fromRow(row));
    return { venues: [...byId.values()], categories: settings.categories };
  }

  async function create(table, payload) {
    const profile = await waitProfile();
    return request(sb.from(table).insert({ ...payload, created_by: profile?.name || '' }).select().single());
  }
  // Require one affected row so a denied or stale write cannot look successful.
  function update(table, id, patch, previousPhotos) {
    let query = sb.from(table).update(patch).eq('id', id);
    if (previousPhotos) {
      const column = table === 'popup_venues' ? 'photos' : 'teardown_photos';
      query = query.eq(column, JSON.stringify(previousPhotos));
    }
    return request(query.select('id').single());
  }
  function remove(table, id) {
    return request(sb.from(table).delete().eq('id', id).select('id').single());
  }
  const createVenue = payload => create('popup_venues', payload);
  const updateVenue = (id, patch, previousPhotos) => update('popup_venues', id, patch, previousPhotos);
  const deleteVenue = id => remove('popup_venues', id);
  const createSession = async payload => fromRow(await create('popup_sessions', toRow(payload)));
  const updateSession = (id, patch, previousPhotos) => update('popup_sessions', id, toRow(patch), previousPhotos);
  const deleteSession = id => remove('popup_sessions', id);
  const saveCategories = categories => update('popup_settings', 1, { categories });
  function setCheck(sessionId, kind, key, checked) {
    return request(sb.rpc('popup_session_set_check', {
      p_session_id: sessionId, p_kind: kind, p_key: key, p_checked: checked
    }));
  }

  async function upload(folder, file, limit, png = false) {
    const image = new Image();
    image.src = URL.createObjectURL(file);
    try { await image.decode(); }
    finally { URL.revokeObjectURL(image.src); }
    const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    const w = canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    const h = canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!png) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(image, 0, 0, w, h);
    const type = png ? 'image/png' : 'image/jpeg';
    const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.85));
    if (!blob) throw new Error('이미지를 변환하지 못했습니다.');
    const path = folder + '/' + Popup.id() + (png ? '.png' : '.jpg');
    await request(bucket().upload(path, blob, { contentType: type }));
    return { path, w, h };
  }
  const uploadPlanImage = file => upload('plans', file, 2400, file.type === 'image/png');
  const uploadPhoto = async (folder, file) => (await upload(folder, file, 1600)).path;

  async function addTeardownPhoto(sessionId, file) {
    const path = await uploadPhoto('teardown', file);
    return request(sb.rpc('popup_session_add_teardown_photo', { p_session_id: sessionId, p_path: path }));
  }
  async function deleteFile(path) {
    await request(bucket().remove([path]));
    signedUrls.delete(path);
  }
  async function getSignedUrl(path) {
    const cached = signedUrls.get(path);
    if (cached?.expires > Date.now()) return cached.url;
    const { signedUrl } = await request(bucket().createSignedUrl(path, 3600));
    signedUrls.set(path, { url: signedUrl, expires: Date.now() + 50 * 60 * 1000 });
    return signedUrl;
  }

  return { waitProfile, canManage, load, createVenue, updateVenue, deleteVenue, createSession,
    updateSession, deleteSession, saveCategories, setCheck, uploadPlanImage, uploadPhoto,
    addTeardownPhoto, deleteFile, getSignedUrl };
})();

export default defineEventHandler(async (event) => {
  const user = await getUser(event);
  return await montageDetail(await adminPb(), getRouterParam(event, 'id')!, user);
});

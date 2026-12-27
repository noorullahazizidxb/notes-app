import { handle } from '../_lib/http.js';
import { endSession } from '../_lib/auth.js';

export default handle(['POST'], async (req, res) => {
  endSession(req, res);
  res.status(200).json({ ok: true });
});

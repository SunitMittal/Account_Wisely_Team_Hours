const jwt = require("jsonwebtoken");
const { User } = require("./models");
const { wrap, fail } = require("./util");

const COOKIE = "th_session";
const secret = () => process.env.JWT_SECRET;
const cookieOpts = () => ({
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 12 * 60 * 60 * 1000,
});

function signIn(res, user) {
  const token = jwt.sign(
    { uid: String(user._id), tv: user.tokenVersion },
    secret(), { expiresIn: "12h" },
  );
  res.cookie(COOKIE, token, cookieOpts());
}

function signOut(res) {
  res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
}

// Loads the signed-in user on every request, so a deactivated account or a reset password takes effect at once.
const requireUser = (opts = {}) =>
  wrap(async (req, res, next) => {
    let p;
    try {
      p = jwt.verify(req.cookies[COOKIE] || "", secret());
    } catch (e) {
      fail(401, "Please sign in.");
    }
    const user = await User.findById(p.uid);
    if (!user || !user.active || user.tokenVersion !== p.tv)
      fail(401, "Please sign in.");

    if (user.mustChange && !opts.allowMustChange)
      fail(403, "Set your own password first.");

    req.user = user;
    next();
  });

const requireAdmin = [
  requireUser(), (req, res, next) =>
    req.user.role === "admin" ? next() : next(
      Object.assign(new Error("This is for administrators only."),
      { status: 403 }),
    ),
];

// Changes are accepted only as JSON sent by this app's own pages, which blocks cross-site form posts.
function sameSiteOnly(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method))
    return next();

  if (req.get("X-Requested-With") !== "teamhours")
    return res.status(400).json({ error: "Request not accepted." });
  next();
}

const publicUser = (u) => ({
  id: String(u._id),
  name: u.name,
  username: u.username,
  role: u.role,
  mustChange: u.mustChange,
});

module.exports = {
  signIn,
  signOut,
  requireUser,
  requireAdmin,
  sameSiteOnly,
  publicUser,
};

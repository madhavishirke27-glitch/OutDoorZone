// Auth helper module - OutDoorZone Web App (Compat SDK)

// ============================================
// OutDoorZone - Authorized Admin / Owner Accounts
// ============================================
// To add or change owner/admin access, add your email address(es) below.
// Any user with an email in this list OR with isAdmin: true / role: 'admin'
// in Firestore will have full administrative privileges.
var AUTHORIZED_ADMIN_EMAILS = [
    'madhvishirke27@gmail.com'
];

// Default admin email reference
var ADMIN_EMAIL = AUTHORIZED_ADMIN_EMAILS[0];

/**
 * Checks whether an authenticated user has admin privileges.
 * Validates by email whitelist AND/OR Firestore user document flags (isAdmin: true or role: 'admin').
 */
function isAuthorizedAdmin(email, userData) {
    if (!email && !userData) return false;
    var normalizedEmail = (email || '').toLowerCase().trim();
    var emailMatch = AUTHORIZED_ADMIN_EMAILS.some(function (adm) {
        return adm.toLowerCase().trim() === normalizedEmail;
    });
    var roleMatch = Boolean(userData && (userData.isAdmin === true || userData.role === 'admin'));
    return emailMatch || roleMatch;
}

function authGuard() {
    return new Promise(function (resolve) {
        auth.onAuthStateChanged(function (user) {
            if (!user) {
                var isAdminPage = window.location.pathname.includes('/admin/');
                window.location.href = isAdminPage ? '../index.html' : 'index.html';
                return;
            }
            resolve(user);
        });
    });
}

function adminGuard() {
    return new Promise(function (resolve) {
        auth.onAuthStateChanged(async function (user) {
            if (!user) {
                window.location.href = '../index.html';
                return;
            }

            try {
                var userDoc = await db.collection('users').doc(user.uid).get();
                var userData = userDoc.exists ? userDoc.data() : null;

                if (isAuthorizedAdmin(user.email, userData)) {
                    // If user document is missing or not marked admin, persist admin flags
                    if (!userData || !userData.isAdmin || userData.role !== 'admin') {
                        var adminData = Object.assign({}, userData || {
                            uid: user.uid,
                            name: user.displayName || 'Owner / Admin',
                            email: user.email,
                            phone: '',
                            membership: 'platinum',
                            createdAt: firebase.firestore.FieldValue.serverTimestamp()
                        }, { isAdmin: true, role: 'admin' });
                        await db.collection('users').doc(user.uid).set(adminData, { merge: true });
                        userData = adminData;
                    }
                    resolve({ user: user, userData: userData });
                } else {
                    // Normal registered user trying to access admin pages -> redirect to user home
                    alert('Access denied: Administrator privileges required.');
                    window.location.href = '../home.html';
                }
            } catch (e) {
                console.error('Error during admin verification:', e);
                window.location.href = '../home.html';
            }
        });
    });
}

async function doLogin(email, password) {
    try {
        var cred = await auth.signInWithEmailAndPassword(email, password);
        var userDoc = await db.collection('users').doc(cred.user.uid).get();
        var userData = userDoc.exists ? userDoc.data() : null;

        if (isAuthorizedAdmin(cred.user.email, userData)) {
            // Ensure admin document exists and has admin privileges
            if (!userData || !userData.isAdmin) {
                await db.collection('users').doc(cred.user.uid).set({
                    uid: cred.user.uid,
                    name: (userData && userData.name) ? userData.name : 'Owner / Admin',
                    email: cred.user.email,
                    phone: (userData && userData.phone) ? userData.phone : '',
                    membership: 'platinum',
                    isAdmin: true,
                    role: 'admin',
                    createdAt: (userData && userData.createdAt) ? userData.createdAt : firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            }
            window.location.href = 'admin/dashboard.html';
        } else {
            window.location.href = 'home.html';
        }
        return { success: true };
    } catch (error) {
        return { success: false, error: getFriendlyError(error.code) };
    }
}

async function doRegister(email, password, extra) {
    try {
        var cred = await auth.createUserWithEmailAndPassword(email, password);
        var normalizedEmail = (email || '').toLowerCase().trim();
        var isEmailAdmin = AUTHORIZED_ADMIN_EMAILS.some(function (adm) {
            return adm.toLowerCase().trim() === normalizedEmail;
        });

        await db.collection('users').doc(cred.user.uid).set({
            uid: cred.user.uid,
            name: extra.name || '',
            phone: extra.phone || '',
            email: extra.email || email,
            membership: 'none',
            isAdmin: isEmailAdmin,
            role: isEmailAdmin ? 'admin' : 'user',
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        });

        if (isEmailAdmin) {
            window.location.href = 'admin/dashboard.html';
        } else {
            window.location.href = 'home.html';
        }
        return { success: true };
    } catch (error) {
        return { success: false, error: getFriendlyError(error.code) };
    }
}

async function doLogout() {
    await auth.signOut();
    var isAdminPage = window.location.pathname.includes('/admin/');
    window.location.href = isAdminPage ? '../index.html' : 'index.html';
}

async function doForgotPassword(email) {
    try {
        await auth.sendPasswordResetEmail(email);
        showToast('Password reset email sent! Check your inbox.', 'success');
        return { success: true };
    } catch (error) {
        showToast(getFriendlyError(error.code), 'error');
        return { success: false, error: getFriendlyError(error.code) };
    }
}

async function getCurrentUserData() {
    var user = auth.currentUser;
    if (!user) return null;
    var userDoc = await db.collection('users').doc(user.uid).get();
    return { user: user, userData: userDoc.data() };
}

function getFriendlyError(code) {
    var map = {
        'auth/user-not-found': 'No account found with this email',
        'auth/wrong-password': 'Incorrect password',
        'auth/invalid-credential': 'Invalid email or password',
        'auth/email-already-in-use': 'An account already exists with this email',
        'auth/weak-password': 'Password must be at least 6 characters',
        'auth/invalid-email': 'Invalid email address',
        'auth/too-many-requests': 'Too many attempts. Please try again later',
    };
    return map[code] || 'An error occurred. Please try again.';
}

function showToast(message, type) {
    type = type || 'default';
    var existing = document.querySelector('.toast');
    if (existing) existing.remove();
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () { toast.remove(); }, 3000);
}

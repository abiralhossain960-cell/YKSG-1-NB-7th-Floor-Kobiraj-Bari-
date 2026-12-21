
import { auth, db } from "./firebase.js";

import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
    collection,
    addDoc,
    getDocs,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ======================================
// CONFIGURATION
// ======================================

const ROOM_NUMBERS = Array.from({ length: 16 }, (_, i) =>
    String(701 + i)
);

let currentUser = null;
let currentRole = null;
let managedRoom = null;

let students = [];
let roomNames = {};
let roomDescriptions = {};

let registrationInProgress = false;

const $ = (id) => document.getElementById(id);

// ======================================
// HTML ELEMENTS
// ======================================

const loginArea = $("loginArea");
const adminArea = $("adminArea");
const loginForm = $("loginForm");
const loginMessage = $("loginMessage");

const studentForm = $("studentForm");
const studentList = $("studentList");
const studentHeading = $("studentHeading");
const searchInput = $("searchInput");

const studentAuthArea = $("studentAuthArea");
const studentArea = $("studentArea");
const studentLoginForm = $("studentLoginForm");
const studentRegisterForm = $("studentRegisterForm");
const studentProfileForm = $("studentProfileForm");

const studentAuthMessage = $("studentAuthMessage");

// ======================================
// HELPERS
// ======================================

function showMessage(element, message, success = false) {
    if (!element) return;

    element.textContent = message;
    element.style.color = success ? "#22c55e" : "#e8b95b";
}

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function normalizeRoom(room) {
    return String(room ?? "");
}

function getRoomDisplay(room) {
    const number = normalizeRoom(room);
    return roomNames[number] || `Room ${number}`;
}

function isMainAdmin() {
    return currentRole === "admin";
}

function isSubAdmin() {
    return currentRole === "subAdmin";
}

function canManageRoom(room) {
    return isMainAdmin() ||
        (isSubAdmin() && normalizeRoom(room) === managedRoom);
}

function setHidden(element, hidden) {
    if (element) {
        element.classList.toggle("hidden", hidden);
    }
}

function setSelectOptions(select, includeDefault = false) {
    if (!select) return;

    const previousValue = select.value;

    select.innerHTML = includeDefault
        ? '<option value="">Select room</option>'
        : "";

    ROOM_NUMBERS.forEach((room) => {
        const option = document.createElement("option");
        option.value = room;
        option.textContent = `${room} - ${getRoomDisplay(room)}`;
        select.appendChild(option);
    });

    if (ROOM_NUMBERS.includes(previousValue)) {
        select.value = previousValue;
    }
}

// ======================================
// CREATE MISSING ROOM DOCUMENTS
// MAIN ADMIN ONLY
// ======================================

async function initializeRooms() {
    if (!isMainAdmin()) return;

    for (const room of ROOM_NUMBERS) {
        const roomRef = doc(db, "rooms", room);
        const roomSnap = await getDoc(roomRef);

        if (!roomSnap.exists()) {
            await setDoc(roomRef, {
                number: room,
                name: `Room ${room}`,
                description: "",
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
        }
    }
}

// ======================================
// ROOM DIRECTORY
// ======================================

async function loadRooms() {
    try {
        const snapshot = await getDocs(collection(db, "rooms"));

        roomNames = {};
        roomDescriptions = {};

        snapshot.forEach((item) => {
            const data = item.data();

            roomNames[item.id] = data.name || `Room ${item.id}`;
            roomDescriptions[item.id] = data.description || "";
        });

        renderRooms();

        setSelectOptions($("managedRoomSelect"), true);
        setSelectOptions($("studentRoom"), true);

    } catch (error) {
        console.error("Room loading error:", error);
        renderRooms();
    }
}

function renderRooms() {
    const container = $("rooms");
    if (!container) return;

    container.innerHTML = ROOM_NUMBERS.map((room) => {
        const name = getRoomDisplay(room);

        const roomStudents = students.filter(
            student => normalizeRoom(student.room) === room
        );

        const description = roomDescriptions[room] || "";

        return `
            <div class="room-card" data-room="${room}">
                <div class="room-icon">
                    <i class="fa-solid fa-door-open"></i>
                </div>

                <h3>${escapeHTML(name)}</h3>

                <p>Room Number: ${room}</p>

                <p>${roomStudents.length} registered student(s)</p>

                ${description
                    ? `<p>${escapeHTML(description)}</p>`
                    : ""}

                <span class="room-status">View Students</span>
            </div>
        `;
    }).join("");

    container.querySelectorAll(".room-card").forEach((card) => {
        card.addEventListener("click", () => {
            const room = card.dataset.room;

            if (searchInput) {
                searchInput.value = room;
                renderPublicStudents(room);
            }

            $("search")?.scrollIntoView({ behavior: "smooth" });
        });
    });
}

// ======================================
// PUBLIC STUDENT DIRECTORY
// ======================================

async function loadStudents() {
    try {
        const snapshot = await getDocs(collection(db, "students"));

        students = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data()
        }));

        renderPublicStudents();
        renderRooms();

        if (isMainAdmin() || isSubAdmin()) {
            renderManagerStudents();
        }

        if ($("totalStudents")) {
            $("totalStudents").textContent = students.length;
        }

    } catch (error) {
        console.error("Student loading error:", error);
    }
}

function renderPublicStudents(searchTerm = "") {
    if (!studentList) return;

    const term = String(searchTerm || searchInput?.value || "")
        .trim()
        .toLowerCase();

    const filtered = students.filter((student) => {
        const searchable = [
            student.name,
            student.studentId,
            student.department,
            student.room,
            getRoomDisplay(student.room)
        ].join(" ").toLowerCase();

        return searchable.includes(term);
    });

    if (studentHeading) {
        studentHeading.textContent = term
            ? `Search Results (${filtered.length})`
            : "Student Directory";
    }

    if (filtered.length === 0) {
        studentList.innerHTML =
            '<p class="account-note">No student found.</p>';
        return;
    }

    studentList.innerHTML = filtered.map((student) => `
        <div class="student-card">
            <h4>${escapeHTML(student.name || "Unknown Student")}</h4>

            <p><strong>Student ID:</strong>
                ${escapeHTML(student.studentId || "N/A")}
            </p>

            <p><strong>Department:</strong>
                ${escapeHTML(student.department || "N/A")}
            </p>

            <p><strong>Room:</strong>
                ${escapeHTML(getRoomDisplay(student.room))}
                (${escapeHTML(student.room || "N/A")})
            </p>

            <p><strong>Phone:</strong>
                ${student.phone
                    ? `<a href="tel:${escapeHTML(student.phone)}">${escapeHTML(student.phone)}</a>`
                    : "N/A"}
            </p>

            <p><strong>WhatsApp:</strong>
                ${student.whatsapp
                    ? `<a href="https://wa.me/${escapeHTML(student.whatsapp.replace(/[^0-9]/g, ""))}" target="_blank" rel="noopener">Message on WhatsApp</a>`
                    : "N/A"}
            </p>

            <p><strong>Facebook:</strong>
                ${student.facebook
                    ? `<a href="${escapeHTML(student.facebook)}" target="_blank" rel="noopener">Visit Profile</a>`
                    : "N/A"}
            </p>
        </div>
    `).join("");
}

// ======================================
// ROLE CHECK
// ======================================

async function checkUserRole(user) {
    const adminSnap = await getDoc(doc(db, "admins", user.uid));

    if (
        adminSnap.exists() &&
        adminSnap.data().role === "admin"
    ) {
        currentRole = "admin";
        managedRoom = null;
        return true;
    }

    const subAdminSnap = await getDoc(
        doc(db, "roomManagers", user.uid)
    );

    if (!subAdminSnap.exists()) return false;

    const data = subAdminSnap.data();

    if (
        data.role === "subAdmin" &&
        ROOM_NUMBERS.includes(normalizeRoom(data.room))
    ) {
        currentRole = "subAdmin";
        managedRoom = normalizeRoom(data.room);
        return true;
    }

    return false;
}

// ======================================
// MANAGEMENT PANEL
// ======================================

async function showManagementPanel(user) {
    setHidden(loginArea, true);
    setHidden(adminArea, false);
    setHidden(studentAuthArea, true);
    setHidden(studentArea, true);

    if (isMainAdmin()) {
        $("authStatus").textContent = "Main Admin Dashboard";

        $("adminStatus").textContent =
            `Main Admin: ${user.email}`;

        $("managedRoomSelect").disabled = false;
        $("studentRoom").disabled = false;

        setHidden(
            $("pendingApplications")?.parentElement,
            false
        );

        await initializeRooms();

    } else {
        $("authStatus").textContent =
            `Room ${managedRoom} Sub-Admin`;

        $("adminStatus").textContent =
            `Sub-Admin | Room ${managedRoom} | ${user.email}`;

        $("managedRoomSelect").value = managedRoom;
        $("managedRoomSelect").disabled = true;

        $("studentRoom").value = managedRoom;
        $("studentRoom").disabled = true;

        setHidden(
            $("pendingApplications")?.parentElement,
            true
        );
    }

    await loadRooms();
    await loadStudents();

    // FIX: LOAD PENDING APPLICATIONS FOR MAIN ADMIN
    if (isMainAdmin()) {
        await loadPendingApplications();
    }

    if (isSubAdmin()) {
        $("managedRoomSelect").value = managedRoom;
        $("studentRoom").value = managedRoom;
    }

    renderManagerStudents();
}

// ======================================
// MANAGEMENT LOGIN
// ======================================

loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    showMessage(loginMessage, "Logging in...");

    try {
        await signInWithEmailAndPassword(
            auth,
            $("adminEmail").value.trim(),
            $("adminPassword").value
        );

    } catch (error) {
        console.error(error);

        showMessage(
            loginMessage,
            "Login failed: " + error.message
        );
    }
});

// ======================================
// LOGOUT
// ======================================

async function logoutUser() {
    try {
        await signOut(auth);

        currentUser = null;
        currentRole = null;
        managedRoom = null;

        setHidden(adminArea, true);
        setHidden(studentArea, true);
        setHidden(studentAuthArea, false);
        setHidden(loginArea, false);

    } catch (error) {
        console.error("Logout error:", error);
    }
}

$("logoutButton")?.addEventListener("click", logoutUser);
$("studentLogoutButton")?.addEventListener("click", logoutUser);

// ======================================
// STUDENT REGISTRATION
// ======================================

studentRegisterForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = $("registerName").value.trim();
    const studentId = $("registerStudentId").value.trim();
    const department = $("registerDepartment").value.trim();
    const email = $("registerEmail").value.trim();
    const phone = $("registerPhone").value.trim();
    const whatsapp = $("registerWhatsapp").value.trim();
    const facebook = $("registerFacebook").value.trim();
    const password = $("registerPassword").value;

    if (!name || !studentId || !department || !email || !password) {
        showMessage(
            studentAuthMessage,
            "Please fill in all required fields."
        );
        return;
    }

    registrationInProgress = true;

    showMessage(
        studentAuthMessage,
        "Submitting registration..."
    );

    let createdUser = null;

    try {
        const credential = await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

        createdUser = credential.user;

        await setDoc(doc(db, "applications", createdUser.uid), {
            uid: createdUser.uid,
            name,
            studentId,
            department,
            email,
            phone,
            whatsapp,
            facebook,
            status: "pending",
            createdAt: serverTimestamp()
        });

        await signOut(auth);

        studentRegisterForm.reset();

        showMessage(
            studentAuthMessage,
            "Registration submitted. Please wait for Admin approval.",
            true
        );

    } catch (error) {
        console.error("Registration error:", error);

        if (createdUser) {
            try {
                await signOut(auth);
            } catch (logoutError) {
                console.error(logoutError);
            }
        }

        showMessage(
            studentAuthMessage,
            "Registration failed: " + error.message
        );

    } finally {
        registrationInProgress = false;
    }
});

// ======================================
// STUDENT LOGIN
// ======================================

studentLoginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    showMessage(studentAuthMessage, "Checking account...");

    try {
        await signInWithEmailAndPassword(
            auth,
            $("studentLoginEmail").value.trim(),
            $("studentLoginPassword").value
        );

    } catch (error) {
        console.error(error);

        showMessage(
            studentAuthMessage,
            "Login failed: " + error.message
        );
    }
});

// ======================================
// STUDENT PROFILE
// ======================================

async function showStudentProfile(user) {
    const studentRef = doc(db, "students", user.uid);
    const studentSnap = await getDoc(studentRef);

    if (!studentSnap.exists()) {
        const applicationSnap = await getDoc(
            doc(db, "applications", user.uid)
        );

        if (applicationSnap.exists()) {
            const application = applicationSnap.data();

            if (application.status === "pending") {
                showMessage(
                    studentAuthMessage,
                    "Your registration is waiting for Admin approval."
                );
            } else if (application.status === "rejected") {
                showMessage(
                    studentAuthMessage,
                    "Your registration was not approved. Please contact Admin."
                );
            } else {
                showMessage(
                    studentAuthMessage,
                    "Your student account is not active yet."
                );
            }
        } else {
            showMessage(
                studentAuthMessage,
                "No approved student profile found."
            );
        }

        await signOut(auth);
        return;
    }

    const data = studentSnap.data();

    setHidden(studentAuthArea, true);
    setHidden(studentArea, false);
    setHidden(adminArea, true);
    setHidden(loginArea, true);

    $("profileName").value = data.name || "";
    $("profileStudentId").value = data.studentId || "";
    $("profileDepartment").value = data.department || "";

    $("profileRoom").value = data.room
        ? `${getRoomDisplay(data.room)} (${data.room})`
        : "Not assigned";

    $("profilePhone").value = data.phone || "";
    $("profileWhatsapp").value = data.whatsapp || "";
    $("profileFacebook").value = data.facebook || "";

    $("studentApprovalStatus").textContent =
        `Approved Student Account | ${user.email}`;
}

studentProfileForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser) return;

    try {
        await updateDoc(doc(db, "students", currentUser.uid), {
            name: $("profileName").value.trim(),
            department: $("profileDepartment").value.trim(),
            phone: $("profilePhone").value.trim(),
            whatsapp: $("profileWhatsapp").value.trim(),
            facebook: $("profileFacebook").value.trim(),
            updatedAt: serverTimestamp()
        });

        showMessage(
            $("profileMessage"),
            "Profile updated successfully.",
            true
        );

        await loadStudents();

    } catch (error) {
        console.error(error);

        showMessage(
            $("profileMessage"),
            "Profile update failed: " + error.message
        );
    }
});

// ======================================
// ADD STUDENT
// ======================================

studentForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser || (!isMainAdmin() && !isSubAdmin())) return;

    const room = normalizeRoom($("studentRoom").value);

    if (!ROOM_NUMBERS.includes(room) || !canManageRoom(room)) {
        showMessage(
            $("studentFormMessage"),
            "You are not allowed to add students to this room."
        );
        return;
    }

    const studentData = {
        name: $("studentName").value.trim(),
        studentId: $("studentId").value.trim(),
        department: $("studentDepartment").value.trim(),
        room,
        phone: $("studentPhone").value.trim(),
        whatsapp: $("studentWhatsapp").value.trim(),
        facebook: $("studentFacebook").value.trim(),
        ownerUid: null,
        approved: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    };

    try {
        await addDoc(collection(db, "students"), studentData);

        studentForm.reset();

        if (isSubAdmin()) {
            $("studentRoom").value = managedRoom;
        }

        showMessage(
            $("studentFormMessage"),
            "Student added successfully.",
            true
        );

        await loadStudents();

    } catch (error) {
        console.error(error);

        showMessage(
            $("studentFormMessage"),
            "Could not add student: " + error.message
        );
    }
});

// ======================================
// PENDING APPLICATIONS
// ======================================

async function loadPendingApplications() {
    const container = $("pendingApplications");

    if (!container || !isMainAdmin()) return;

    container.innerHTML =
        '<p class="account-note">Loading applications...</p>';

    try {
        const snapshot = await getDocs(
            collection(db, "applications")
        );

        const applications = snapshot.docs
            .map(item => ({
                id: item.id,
                ...item.data()
            }))
            .filter(item => item.status === "pending");

        if (applications.length === 0) {
            container.innerHTML =
                '<p class="account-note">No pending applications.</p>';
            return;
        }

        container.innerHTML = applications.map(app => `
            <div class="student-card">
                <h4>${escapeHTML(app.name || "Unknown Student")}</h4>

                <p>Student ID: ${escapeHTML(app.studentId || "N/A")}</p>
                <p>Department: ${escapeHTML(app.department || "N/A")}</p>
                <p>Email: ${escapeHTML(app.email || "N/A")}</p>
                <p>Phone: ${escapeHTML(app.phone || "N/A")}</p>

                <div class="student-actions">
                    <select id="approveRoom-${escapeHTML(app.id)}">
                        <option value="">Assign Room</option>
                        ${ROOM_NUMBERS.map(room => `
                            <option value="${room}">${room}</option>
                        `).join("")}
                    </select>

                    <button type="button"
                        class="primary-btn"
                        data-approve="${escapeHTML(app.id)}">
                        Approve
                    </button>

                    <button type="button"
                        class="danger-btn"
                        data-reject="${escapeHTML(app.id)}">
                        Reject
                    </button>
                </div>
            </div>
        `).join("");

    } catch (error) {
        console.error("Application loading error:", error);

        container.innerHTML =
            `<p class="account-note">Could not load applications: ${escapeHTML(error.message)}</p>`;
    }
}

// ======================================
// APPROVE / REJECT APPLICATION
// ======================================

$("pendingApplications")?.addEventListener("click", async (event) => {
    const button = event.target.closest("button");

    if (!button || !isMainAdmin()) return;

    const approveId = button.dataset.approve;
    const rejectId = button.dataset.reject;

    if (approveId) {
        const room = normalizeRoom(
            $(`approveRoom-${approveId}`)?.value
        );

        if (!ROOM_NUMBERS.includes(room)) {
            alert("Please select a room first.");
            return;
        }

        try {
            button.disabled = true;
            button.textContent = "Approving...";

            const applicationRef = doc(db, "applications", approveId);
            const applicationSnap = await getDoc(applicationRef);

            if (!applicationSnap.exists()) {
                alert("Application not found.");
                await loadPendingApplications();
                return;
            }

            const app = applicationSnap.data();

            await setDoc(doc(db, "students", approveId), {
                uid: approveId,
                ownerUid: approveId,
                name: app.name || "",
                studentId: app.studentId || "",
                department: app.department || "",
                phone: app.phone || "",
                whatsapp: app.whatsapp || "",
                facebook: app.facebook || "",
                room,
                approved: true,
                createdAt: app.createdAt || serverTimestamp(),
                updatedAt: serverTimestamp()
            });

            await deleteDoc(applicationRef);

            alert("Student approved and room assigned.");

            await loadPendingApplications();
            await loadStudents();

        } catch (error) {
            console.error("Approval error:", error);

            alert("Approval failed: " + error.message);

            await loadPendingApplications();
        }
    }

    if (rejectId) {
        if (!confirm("Are you sure you want to reject this application?")) {
            return;
        }

        try {
            button.disabled = true;
            button.textContent = "Rejecting...";

            await updateDoc(doc(db, "applications", rejectId), {
                status: "rejected",
                updatedAt: serverTimestamp()
            });

            alert("Application rejected.");

            await loadPendingApplications();

        } catch (error) {
            console.error("Rejection error:", error);

            alert("Rejection failed: " + error.message);

            await loadPendingApplications();
        }
    }
});

// ======================================
// MANAGE STUDENTS
// ======================================

function renderManagerStudents() {
    const container = $("managerStudentList");
    if (!container) return;

    if (!isMainAdmin() && !isSubAdmin()) {
        container.innerHTML =
            '<p class="account-note">Login with an authorized account to manage students.</p>';
        return;
    }

    const manageableStudents = students.filter(student =>
        canManageRoom(student.room)
    );

    if (manageableStudents.length === 0) {
        container.innerHTML =
            '<p class="account-note">No students found in your permitted room.</p>';
        return;
    }

    container.innerHTML = manageableStudents.map(student => `
        <div class="student-card">
            <h4>${escapeHTML(student.name || "Unknown Student")}</h4>

            <p>ID: ${escapeHTML(student.studentId || "N/A")}</p>
            <p>Department: ${escapeHTML(student.department || "N/A")}</p>
            <p>Room: ${escapeHTML(student.room || "N/A")}</p>

            <div class="student-actions">
                <button type="button"
                    class="secondary-btn"
                    data-edit-student="${escapeHTML(student.id)}">
                    Edit
                </button>

                <button type="button"
                    class="danger-btn"
                    data-delete-student="${escapeHTML(student.id)}">
                    Delete
                </button>
            </div>
        </div>
    `).join("");
}

$("managerStudentList")?.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    const editId = button.dataset.editStudent;
    const deleteId = button.dataset.deleteStudent;

    if (!isMainAdmin() && !isSubAdmin()) return;

    if (editId) {
        const student = students.find(item => item.id === editId);

        if (!student || !canManageRoom(student.room)) return;

        const name = prompt("Student Name:", student.name || "");
        if (name === null) return;

        const department = prompt(
            "Department:",
            student.department || ""
        );
        if (department === null) return;

        const phone = prompt("Phone Number:", student.phone || "");
        if (phone === null) return;

        const whatsapp = prompt(
            "WhatsApp Number:",
            student.whatsapp || ""
        );
        if (whatsapp === null) return;

        const facebook = prompt(
            "Facebook Profile Link:",
            student.facebook || ""
        );
        if (facebook === null) return;

        try {
            await updateDoc(doc(db, "students", editId), {
                name: name.trim(),
                department: department.trim(),
                phone: phone.trim(),
                whatsapp: whatsapp.trim(),
                facebook: facebook.trim(),
                updatedAt: serverTimestamp()
            });

            alert("Student updated successfully.");

            await loadStudents();

        } catch (error) {
            console.error(error);
            alert("Update failed: " + error.message);
        }
    }

    if (deleteId) {
        const student = students.find(item => item.id === deleteId);

        if (!student || !canManageRoom(student.room)) return;

        if (!confirm(`Delete ${student.name} from Room ${student.room}?`)) {
            return;
        }

        try {
            await deleteDoc(doc(db, "students", deleteId));

            alert("Student deleted successfully.");

            await loadStudents();

        } catch (error) {
            console.error(error);
            alert("Delete failed: " + error.message);
        }
    }
});

// ======================================
// ROOM NAME AND DETAILS
// ======================================

$("roomNameForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser) return;

    const room = normalizeRoom($("managedRoomSelect").value);
    const name = $("customRoomName").value.trim();
    const description = $("roomDescription")?.value.trim() || "";

    if (!ROOM_NUMBERS.includes(room)) {
        showMessage($("roomMessage"), "Select a valid room.");
        return;
    }

    if (!canManageRoom(room)) {
        showMessage(
            $("roomMessage"),
            "You cannot change another room's details."
        );
        return;
    }

    if (!name) {
        showMessage($("roomMessage"), "Enter a room name.");
        return;
    }

    try {
        const roomRef = doc(db, "rooms", room);
        const roomSnap = await getDoc(roomRef);

        if (!roomSnap.exists()) {
            showMessage(
                $("roomMessage"),
                "Room record is missing. Contact Main Admin."
            );
            return;
        }

        await updateDoc(roomRef, {
            name,
            description,
            updatedAt: serverTimestamp()
        });

        roomNames[room] = name;
        roomDescriptions[room] = description;

        showMessage(
            $("roomMessage"),
            "Room details updated successfully.",
            true
        );

        renderRooms();

    } catch (error) {
        console.error(error);

        showMessage(
            $("roomMessage"),
            "Could not update room: " + error.message
        );
    }
});

$("managedRoomSelect")?.addEventListener("change", () => {
    const room = normalizeRoom($("managedRoomSelect").value);

    $("customRoomName").value = room
        ? roomNames[room] || `Room ${room}`
        : "";

    if ($("roomDescription")) {
        $("roomDescription").value =
            roomDescriptions[room] || "";
    }
});

// ======================================
// SEARCH
// ======================================

searchInput?.addEventListener("input", () => {
    renderPublicStudents(searchInput.value);
});

// ======================================
// AUTH STATE LISTENER
// ======================================

onAuthStateChanged(auth, async (user) => {
    if (registrationInProgress && user) return;

    currentUser = user;
    currentRole = null;
    managedRoom = null;

    if (!user) {
        setHidden(loginArea, false);
        setHidden(adminArea, true);
        setHidden(studentAuthArea, false);
        setHidden(studentArea, true);

        await loadRooms();
        await loadStudents();

        return;
    }

    try {
        const hasManagementRole = await checkUserRole(user);

        if (hasManagementRole) {
            await showManagementPanel(user);
            return;
        }

        await showStudentProfile(user);

    } catch (error) {
        console.error("Account verification error:", error);

        showMessage(
            studentAuthMessage,
            "Could not verify account permissions: " + error.message
        );

        await signOut(auth);
    }
});

// ======================================
// INITIAL LOAD
// ======================================

async function initializeApp() {
    if ($("totalRooms")) {
        $("totalRooms").textContent = ROOM_NUMBERS.length;
    }

    renderRooms();

    await loadRooms();
    await loadStudents();
}

initializeApp();

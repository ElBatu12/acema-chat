import uuid
import jwt
import socketio
from app.database import SessionLocal
from app.services.chat_service import get_chat_by_id
from app.services.message_service import create_message
from app.services.user_service import get_user_by_id
from app.utils.security import decode_token

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")

connected_users: dict[str, str] = {}
user_names: dict[str, str] = {}


def get_online_user_ids() -> list[str]:
    return list(set(connected_users.values()))


@sio.event
async def connect(sid: str, environ: dict, auth: dict) -> None:
    if not auth or not auth.get("token"):
        raise socketio.exceptions.ConnectionRefusedError("Autenticación requerida")

    try:
        payload = decode_token(auth["token"])
        user_id_str: str | None = payload.get("sub")
        if not user_id_str:
            raise socketio.exceptions.ConnectionRefusedError("Token inválido")

        user_id = uuid.UUID(user_id_str)
        db = SessionLocal()
        try:
            user = get_user_by_id(db, user_id)
            if not user:
                raise socketio.exceptions.ConnectionRefusedError("Usuario no encontrado")

            was_online = user_id_str in connected_users.values()
            connected_users[sid] = user_id_str
            user_names[user_id_str] = user.name
            await sio.enter_room(sid, f"user_{user_id_str}")
            if not was_online:
                await sio.emit(
                    "user_online",
                    {"user_id": user_id_str, "name": user.name},
                    skip_sid=sid,
                )
        finally:
            db.close()

    except socketio.exceptions.ConnectionRefusedError:
        raise
    except (jwt.PyJWTError, ValueError):
        raise socketio.exceptions.ConnectionRefusedError("Token inválido")


@sio.event
async def disconnect(sid: str) -> None:
    user_id = connected_users.pop(sid, None)
    if user_id and user_id not in connected_users.values():
        name = user_names.pop(user_id, "")
        await sio.emit("user_offline", {"user_id": user_id, "name": name})


@sio.on("get_online_users")
async def handle_get_online_users(sid: str) -> list[str]:
    if sid not in connected_users:
        return []
    return get_online_user_ids()


@sio.on("join_chat")
async def handle_join_chat(sid: str, chat_id: str) -> None:
    if sid not in connected_users:
        return
    await sio.enter_room(sid, f"chat_{chat_id}")


@sio.on("leave_chat")
async def handle_leave_chat(sid: str, chat_id: str) -> None:
    await sio.leave_room(sid, f"chat_{chat_id}")


@sio.on("send_message")
async def handle_send_message(sid: str, data: dict) -> dict:
    user_id_str = connected_users.get(sid)
    if not user_id_str:
        return {"ok": False, "error": "No autenticado"}

    chat_id_str = data.get("chat_id")
    content = (data.get("content") or "").strip()
    if not chat_id_str or not content:
        return {"ok": False, "error": "Datos inválidos"}

    try:
        user_id = uuid.UUID(user_id_str)
        chat_id = uuid.UUID(chat_id_str)
    except ValueError:
        return {"ok": False, "error": "ID inválido"}

    db = SessionLocal()
    try:
        chat = get_chat_by_id(db, chat_id, user_id)
        if not chat:
            return {"ok": False, "error": "Chat no encontrado"}

        message = create_message(db, chat_id, user_id, content)
        sender = get_user_by_id(db, user_id)
        sender_name = sender.name if sender else "Usuario"
        created_at_iso = message.created_at.isoformat()

        payload = {
            "id": str(message.id),
            "chat_id": str(message.chat_id),
            "sender_id": str(message.sender_id),
            "sender_name": sender_name,
            "sender": {
                "id": str(message.sender_id),
                "name": sender_name,
                "email": sender.email if sender else "",
            },
            "content": message.content,
            "created_at": created_at_iso,
        }

        for participant in chat.participants:
            user_room = f"user_{participant.user_id}"
            await sio.emit("new_message", payload, room=user_room)
            await sio.emit("chat_updated", payload, room=user_room)

        return {"ok": True, "message": payload}
    finally:
        db.close()


@sio.on("typing")
async def handle_typing(sid: str, data: dict) -> None:
    user_id_str = connected_users.get(sid)
    if not user_id_str:
        return

    chat_id = data.get("chat_id")
    if not chat_id:
        return

    await sio.emit(
        "user_typing",
        {"chat_id": chat_id, "user_id": user_id_str, "is_typing": bool(data.get("is_typing"))},
        room=f"chat_{chat_id}",
        skip_sid=sid,
    )
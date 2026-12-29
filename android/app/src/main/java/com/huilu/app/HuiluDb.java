package com.huilu.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Local SQLite store for Huilu on Android.
 *
 * kv     : key/value JSON documents (settings, paused session, stats)
 * revlog : append-only review events (one JSON object per row) for future multi-device merge
 *
 * Nothing here talks to a network. WebDAV sync will layer on top of revlog in a later stage.
 */
public class HuiluDb extends SQLiteOpenHelper {

    public static final String DB_NAME = "huilu.db";
    private static final int DB_VERSION = 1;
    private static final String TABLE_KV = "kv";
    private static final String TABLE_REVLOG = "revlog";

    public HuiluDb(Context context) {
        super(context.getApplicationContext(), DB_NAME, null, DB_VERSION);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE " + TABLE_KV + " ("
                + "k TEXT PRIMARY KEY NOT NULL, "
                + "v TEXT NOT NULL, "
                + "updated_at INTEGER NOT NULL)");
        db.execSQL("CREATE TABLE " + TABLE_REVLOG + " ("
                + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                + "payload TEXT NOT NULL, "
                + "created_at INTEGER NOT NULL)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // v1 is the first schema. Future versions migrate explicitly here.
    }

    public synchronized String getValue(String key, String fallback) {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT v FROM " + TABLE_KV + " WHERE k = ?", new String[]{key})) {
            return c.moveToFirst() ? c.getString(0) : fallback;
        }
    }

    public synchronized boolean setValue(String key, String value) {
        ContentValues cv = new ContentValues();
        cv.put("k", key);
        cv.put("v", value);
        cv.put("updated_at", System.currentTimeMillis());
        return getWritableDatabase().insertWithOnConflict(
                TABLE_KV, null, cv, SQLiteDatabase.CONFLICT_REPLACE) != -1;
    }

    public synchronized void removeValue(String key) {
        getWritableDatabase().delete(TABLE_KV, "k = ?", new String[]{key});
    }

    public synchronized void clearAll() {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            db.delete(TABLE_KV, null, null);
            db.delete(TABLE_REVLOG, null, null);
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        try {
            db.execSQL("DELETE FROM sqlite_sequence WHERE name = ?", new Object[]{TABLE_REVLOG});
        } catch (Exception ignored) {
            // sqlite_sequence only exists when AUTOINCREMENT has been used; safe to ignore.
        }
    }

    public synchronized long appendRevlog(String payload) {
        ContentValues cv = new ContentValues();
        cv.put("payload", payload);
        cv.put("created_at", System.currentTimeMillis());
        return getWritableDatabase().insert(TABLE_REVLOG, null, cv);
    }

    public synchronized int countRevlog() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT COUNT(*) FROM " + TABLE_REVLOG, null)) {
            return c.moveToFirst() ? c.getInt(0) : 0;
        }
    }

    /** limit <= 0 returns ALL events in insertion order; positive limit returns latest `limit` in ascending order. */
    public synchronized String getRevlog(int limit) {
        List<String> rows = new ArrayList<>();
        if (limit <= 0) {
            try (Cursor c = getReadableDatabase().rawQuery(
                    "SELECT payload FROM " + TABLE_REVLOG + " ORDER BY id ASC", null)) {
                while (c.moveToNext()) rows.add(c.getString(0));
            }
        } else {
            try (Cursor c = getReadableDatabase().rawQuery(
                    "SELECT payload FROM (SELECT id, payload FROM " + TABLE_REVLOG + " ORDER BY id DESC LIMIT ?) ORDER BY id ASC",
                    new String[]{String.valueOf(limit)})) {
                while (c.moveToNext()) rows.add(c.getString(1));
            }
        }
        JSONArray out = new JSONArray();
        for (int i = 0; i < rows.size(); i++) {
            try {
                out.put(new JSONObject(rows.get(i)));
            } catch (Exception ignored) {
                // Skip malformed rows rather than breaking the whole log export.
            }
        }
        return out.toString();
    }

    /** Delete only events whose JSON payload.eventId is in the given array. Never touches other rows. */
    public synchronized int deleteRevlogByEventIds(String eventIdsJson) {
        final java.util.Set<String> remaining = new java.util.HashSet<>();
        try {
            JSONArray arr = new JSONArray(eventIdsJson == null ? "[]" : eventIdsJson);
            for (int i = 0; i < arr.length(); i++) {
                String eid = arr.optString(i, "");
                if (!eid.isEmpty()) remaining.add(eid);
            }
        } catch (Exception e) {
            return 0;
        }
        if (remaining.isEmpty()) return 0;
        List<Long> rowIds = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT id, payload FROM " + TABLE_REVLOG + " ORDER BY id DESC", null)) {
            while (c.moveToNext() && !remaining.isEmpty()) {
                try {
                    JSONObject obj = new JSONObject(c.getString(1));
                    String eid = obj.optString("eventId", "");
                    if (remaining.remove(eid)) {
                        rowIds.add(c.getLong(0));
                    }
                } catch (Exception ignored) {
                    // Skip malformed row.
                }
            }
        }
        if (rowIds.isEmpty()) return 0;
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (Long rid : rowIds) {
                db.delete(TABLE_REVLOG, "id = ?", new String[]{String.valueOf(rid)});
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        return rowIds.size();
    }

    /** Read all kv rows whose key starts with `prefix`, returned as a JSON object {key: parsedValue}. */
    public synchronized String getItemsByPrefix(String prefix) {
        JSONObject out = new JSONObject();
        String like = (prefix == null ? "" : prefix).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT k, v FROM " + TABLE_KV + " WHERE k LIKE ? ESCAPE '\\' ORDER BY k ASC",
                new String[]{like})) {
            while (c.moveToNext()) {
                try {
                    out.put(c.getString(0), new org.json.JSONTokener(c.getString(1)).nextValue());
                } catch (Exception ignored) {
                    // Skip malformed value.
                }
            }
        }
        return out.toString();
    }

    /** Replace the whole log after merging another device's revlog. */
    public synchronized boolean replaceRevlog(String jsonArray) {
        try {
            JSONArray arr = new JSONArray(jsonArray == null ? "[]" : jsonArray);
            SQLiteDatabase db = getWritableDatabase();
            db.beginTransaction();
            try {
                db.delete(TABLE_REVLOG, null, null);
                long now = System.currentTimeMillis();
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj == null) {
                        continue;
                    }
                    ContentValues cv = new ContentValues();
                    cv.put("payload", obj.toString());
                    cv.put("created_at", now);
                    db.insert(TABLE_REVLOG, null, cv);
                }
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Remove the latest event (used when the user undoes a mis-tap rating). */
    public synchronized long popRevlog() {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            long id = 0;
            try (Cursor c = db.rawQuery("SELECT id FROM " + TABLE_REVLOG + " ORDER BY id DESC LIMIT 1", null)) {
                if (c.moveToFirst()) {
                    id = c.getLong(0);
                }
            }
            if (id > 0) {
                db.delete(TABLE_REVLOG, "id = ?", new String[]{String.valueOf(id)});
            }
            db.setTransactionSuccessful();
            return id;
        } finally {
            db.endTransaction();
        }
    }
}

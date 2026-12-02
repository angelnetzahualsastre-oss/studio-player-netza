using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

internal static class StudioPlayerServer
{
    private const int MaxBytes = 20 * 1024 * 1024;
    private const int MaxSeconds = 30;
    private const int Pbkdf2Iterations = 100000;

    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly object DataLock = new object();

    private static string root;
    private static string dataDir;
    private static string uploadsDir;
    private static string usersFile;
    private static string videosFile;
    private static string sessionsFile;

    private static bool r2Enabled;
    private static string r2AccountId;
    private static string r2AccessKeyId;
    private static string r2SecretAccessKey;
    private static string r2Bucket;
    private static string r2Endpoint;
    private static string r2Region = "auto";
    private static string r2PublicBaseUrl;
    private static string r2Prefix = "studioplayer";

    private static List<UserAccount> users = new List<UserAccount>();
    private static List<VideoRecord> videos = new List<VideoRecord>();
    private static List<SessionRecord> sessions = new List<SessionRecord>();

    private static readonly Dictionary<string, List<DateTime>> uploadLog = new Dictionary<string, List<DateTime>>();
    private static readonly Dictionary<string, List<DateTime>> loginFails = new Dictionary<string, List<DateTime>>();

    private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        { ".html", "text/html; charset=utf-8" },
        { ".css", "text/css; charset=utf-8" },
        { ".js", "application/javascript; charset=utf-8" },
        { ".json", "application/json; charset=utf-8" },
        { ".webmanifest", "application/manifest+json; charset=utf-8" },
        { ".ico", "image/x-icon" },
        { ".png", "image/png" },
        { ".jpg", "image/jpeg" },
        { ".jpeg", "image/jpeg" },
        { ".svg", "image/svg+xml" },
        { ".mp4", "video/mp4" },
        { ".webm", "video/webm" },
        { ".ogv", "video/ogg" },
        { ".mov", "video/quicktime" },
        { ".zip", "application/zip" }
    };

    public class UserAccount
    {
        public string id { get; set; }
        public string username { get; set; }
        public string displayName { get; set; }
        public string passwordHash { get; set; }
        public string salt { get; set; }
        public bool isAdmin { get; set; }
        public string createdAt { get; set; }
    }

    public class VideoRecord
    {
        public string id { get; set; }
        public string title { get; set; }
        public string author { get; set; }
        public string userId { get; set; }
        public string storedName { get; set; }
        public string mimeType { get; set; }
        public long size { get; set; }
        public double duration { get; set; }
        public string createdAt { get; set; }
        public int views { get; set; }
        public List<string> likedBy { get; set; }
        public string storage { get; set; }
        public string objectKey { get; set; }
    }

    public class SessionRecord
    {
        public string token { get; set; }
        public string userId { get; set; }
        public string createdAt { get; set; }
    }

    private static void Main(string[] args)
    {
        root = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory);

        dataDir = Environment.GetEnvironmentVariable("STUDIOPLAYER_DATA_DIR");
        if (string.IsNullOrWhiteSpace(dataDir)) dataDir = Path.Combine(root, "data");
        uploadsDir = Environment.GetEnvironmentVariable("STUDIOPLAYER_UPLOADS_DIR");
        if (string.IsNullOrWhiteSpace(uploadsDir)) uploadsDir = Path.Combine(root, "uploads");

        usersFile = Path.Combine(dataDir, "users.json");
        videosFile = Path.Combine(dataDir, "videos.json");
        sessionsFile = Path.Combine(dataDir, "sessions.json");

        Directory.CreateDirectory(dataDir);
        Directory.CreateDirectory(uploadsDir);

        InitR2();
        LoadData();

        int port = 8000;
        string portEnv = Environment.GetEnvironmentVariable("PORT");
        int parsedPort;
        if (int.TryParse(portEnv, out parsedPort) && parsedPort > 1024 && parsedPort < 65536) port = parsedPort;

        bool publicMode = false;
        foreach (string arg in args)
        {
            if (arg.StartsWith("--port=", StringComparison.OrdinalIgnoreCase))
            {
                int parsed;
                if (int.TryParse(arg.Substring(7), out parsed) && parsed > 1024 && parsed < 65536) port = parsed;
            }
            else if (string.Equals(arg, "--public", StringComparison.OrdinalIgnoreCase))
            {
                publicMode = true;
            }
        }

        bool onMono = Type.GetType("Mono.Runtime") != null;
        string host = publicMode ? (onMono ? "*" : "+") : "localhost";
        string prefix = "http://" + host + ":" + port + "/";
        HttpListener listener = new HttpListener();
        listener.Prefixes.Add(prefix);

        try
        {
            listener.Start();
        }
        catch (Exception ex)
        {
            Console.WriteLine("No se pudo iniciar el servidor en " + prefix);
            Console.WriteLine(ex.Message);
            if (!onMono)
            {
                Console.WriteLine("Si usas --public, abre CMD como administrador y ejecuta:");
                Console.WriteLine("netsh http add urlacl url=" + prefix + " user=%USERDOMAIN%\\%USERNAME%");
                Console.ReadKey();
            }
            return;
        }

        Console.WriteLine("Studio Player Netza Server");
        Console.WriteLine("URL: " + (publicMode ? "http://TU-IP:" + port + "/" : prefix));
        Console.WriteLine("Límites: " + MaxSeconds + " s / " + (MaxBytes / 1024 / 1024) + " MB por video");
        Console.WriteLine("Datos: " + dataDir);
        Console.WriteLine("Almacenamiento de videos: " + (r2Enabled ? "Cloudflare R2 (" + r2Bucket + ")" : "disco local"));
        Console.WriteLine("Pulsa Ctrl+C para detener.");

        while (true)
        {
            HttpListenerContext context = listener.GetContext();
            try
            {
                Handle(context);
            }
            catch (Exception ex)
            {
                try { WriteError(context, 500, "Error interno: " + ex.Message); }
                catch (Exception) { }
            }
            finally
            {
                try { context.Response.OutputStream.Close(); }
                catch (Exception) { }
            }
        }
    }

    /* Cloudflare R2 (S3 compatible) */

    private static void InitR2()
    {
        r2AccountId = (Environment.GetEnvironmentVariable("R2_ACCOUNT_ID") ?? "").Trim();
        r2AccessKeyId = (Environment.GetEnvironmentVariable("R2_ACCESS_KEY_ID") ?? "").Trim();
        r2SecretAccessKey = (Environment.GetEnvironmentVariable("R2_SECRET_ACCESS_KEY") ?? "").Trim();
        r2Bucket = (Environment.GetEnvironmentVariable("R2_BUCKET") ?? "").Trim();
        r2Endpoint = (Environment.GetEnvironmentVariable("R2_ENDPOINT") ?? "").Trim();
        string region = (Environment.GetEnvironmentVariable("R2_REGION") ?? "").Trim();
        if (!string.IsNullOrEmpty(region)) r2Region = region;
        r2PublicBaseUrl = (Environment.GetEnvironmentVariable("R2_PUBLIC_BASE_URL") ?? "").Trim().TrimEnd('/');

        string prefix = (Environment.GetEnvironmentVariable("R2_PREFIX") ?? "").Trim().Trim('/');
        if (!string.IsNullOrEmpty(prefix)) r2Prefix = prefix;

        if (!string.IsNullOrEmpty(r2AccountId) &&
            !string.IsNullOrEmpty(r2AccessKeyId) &&
            !string.IsNullOrEmpty(r2SecretAccessKey) &&
            !string.IsNullOrEmpty(r2Bucket))
        {
            if (string.IsNullOrEmpty(r2Endpoint))
                r2Endpoint = "https://" + r2AccountId + ".r2.cloudflarestorage.com";
            r2Enabled = true;
            try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; }
            catch (Exception) { }
        }
    }

    private static byte[] HmacSha256(byte[] key, string data)
    {
        using (HMACSHA256 hmac = new HMACSHA256(key))
        {
            return hmac.ComputeHash(Encoding.UTF8.GetBytes(data));
        }
    }

    private static string Hex(byte[] bytes)
    {
        StringBuilder builder = new StringBuilder(bytes.Length * 2);
        for (int i = 0; i < bytes.Length; i++) builder.Append(bytes[i].ToString("x2", CultureInfo.InvariantCulture));
        return builder.ToString();
    }

    private static string Sha256Hex(byte[] data)
    {
        using (SHA256 sha = SHA256.Create())
        {
            return Hex(sha.ComputeHash(data));
        }
    }

    private static string R2UrlEncode(string value)
    {
        return Uri.EscapeDataString(value).Replace("%7E", "~");
    }

    private static string R2CanonicalUri(string key)
    {
        string[] parts = key.Split('/');
        for (int i = 0; i < parts.Length; i++) parts[i] = R2UrlEncode(parts[i]);
        return "/" + R2UrlEncode(r2Bucket) + "/" + string.Join("/", parts);
    }

    private static void R2ApplyRange(HttpWebRequest request, string range)
    {
        if (string.IsNullOrEmpty(range)) return;

        string value = range.Trim();
        if (value.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase)) value = value.Substring(6);
        string first = value.Split(',')[0].Trim();
        int dash = first.IndexOf('-');
        if (dash < 0) return;

        string startText = first.Substring(0, dash).Trim();
        string endText = first.Substring(dash + 1).Trim();
        long start;
        long end;

        if (startText.Length == 0)
        {
            if (long.TryParse(endText, NumberStyles.Integer, CultureInfo.InvariantCulture, out end) && end > 0)
                request.AddRange(-end);
            return;
        }

        if (!long.TryParse(startText, NumberStyles.Integer, CultureInfo.InvariantCulture, out start)) return;

        if (endText.Length == 0)
        {
            request.AddRange(start);
        }
        else if (long.TryParse(endText, NumberStyles.Integer, CultureInfo.InvariantCulture, out end) && end >= start)
        {
            request.AddRange(start, end);
        }
    }

    private static string R2Sign(string method, string canonicalUri, string canonicalQuery,
        string canonicalHeaders, string signedHeaders, string payloadHash,
        string now, string date, string region, string accessKey, string secret)
    {
        string canonicalRequest = method + "\n" +
                                  canonicalUri + "\n" +
                                  canonicalQuery + "\n" +
                                  canonicalHeaders + "\n" +
                                  signedHeaders + "\n" +
                                  payloadHash;

        string scope = date + "/" + region + "/s3/aws4_request";
        string stringToSign = "AWS4-HMAC-SHA256\n" + now + "\n" + scope + "\n" +
                              Sha256Hex(Encoding.UTF8.GetBytes(canonicalRequest));

        byte[] kDate = HmacSha256(Encoding.UTF8.GetBytes("AWS4" + secret), date);
        byte[] kRegion = HmacSha256(kDate, region);
        byte[] kService = HmacSha256(kRegion, "s3");
        byte[] kSigning = HmacSha256(kService, "aws4_request");
        string signature = Hex(HmacSha256(kSigning, stringToSign));

        return "AWS4-HMAC-SHA256 Credential=" + accessKey + "/" + scope +
               ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;
    }

    private static HttpWebResponse R2Request(string method, string key, byte[] body, string contentType, string range)
    {
        if (!r2Enabled) throw new InvalidOperationException("R2 no está configurado.");

        byte[] payload = body ?? new byte[0];
        string payloadHash = Sha256Hex(payload);
        string now = DateTime.UtcNow.ToString("yyyyMMddTHHmmssZ", CultureInfo.InvariantCulture);
        string date = now.Substring(0, 8);
        string host = new Uri(r2Endpoint).Host;
        string canonicalUri = R2CanonicalUri(key);

        string canonicalHeaders = "host:" + host + "\n" +
                                  "x-amz-content-sha256:" + payloadHash + "\n" +
                                  "x-amz-date:" + now + "\n";
        string signedHeaders = "host;x-amz-content-sha256;x-amz-date";
        string authorization = R2Sign(method, canonicalUri, "", canonicalHeaders, signedHeaders,
                                      payloadHash, now, date, r2Region, r2AccessKeyId, r2SecretAccessKey);

        HttpWebRequest request = (HttpWebRequest)WebRequest.Create(r2Endpoint.TrimEnd('/') + canonicalUri);
        request.Method = method;
        request.Host = host;
        request.Timeout = 30000;
        request.ReadWriteTimeout = 30000;
        request.Headers["x-amz-date"] = now;
        request.Headers["x-amz-content-sha256"] = payloadHash;
        request.Headers["Authorization"] = authorization;
        if (!string.IsNullOrEmpty(contentType)) request.ContentType = contentType;
        R2ApplyRange(request, range);

        if (body != null)
        {
            request.ContentLength = body.Length;
            using (Stream stream = request.GetRequestStream())
            {
                stream.Write(body, 0, body.Length);
            }
        }
        else if (method == "PUT" || method == "POST")
        {
            request.ContentLength = 0;
        }

        return (HttpWebResponse)request.GetResponse();
    }

    private static void R2PutObject(string key, byte[] body, string contentType)
    {
        using (HttpWebResponse response = R2Request("PUT", key, body, contentType, null))
        using (Stream stream = response.GetResponseStream())
        {
            if (stream != null)
            {
                byte[] buffer = new byte[8192];
                while (stream.Read(buffer, 0, buffer.Length) > 0) { }
            }
        }
    }

    private static string R2GetText(string key)
    {
        try
        {
            using (HttpWebResponse response = R2Request("GET", key, null, null, null))
            using (Stream stream = response.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }
        catch (WebException ex)
        {
            HttpWebResponse error = ex.Response as HttpWebResponse;
            if (error != null && error.StatusCode == HttpStatusCode.NotFound) return null;
            Console.WriteLine("R2 read error (" + key + "): " + ex.Message);
            return null;
        }
        catch (Exception ex)
        {
            Console.WriteLine("R2 read error (" + key + "): " + ex.Message);
            return null;
        }
    }

    private static void R2DeleteObject(string key)
    {
        try
        {
            using (HttpWebResponse response = R2Request("DELETE", key, null, null, null))
            using (Stream stream = response.GetResponseStream())
            {
                if (stream != null)
                {
                    byte[] buffer = new byte[8192];
                    while (stream.Read(buffer, 0, buffer.Length) > 0) { }
                }
            }
        }
        catch (Exception ex)
        {
            Console.WriteLine("R2 delete error (" + key + "): " + ex.Message);
        }
    }

    private static void R2ProxyVideo(HttpListenerContext context, VideoRecord video)
    {
        string range = context.Request.Headers["Range"];
        try
        {
            using (HttpWebResponse response = R2Request("GET", video.objectKey, null, null, range))
            {
                context.Response.StatusCode = (int)response.StatusCode;
                context.Response.ContentType = string.IsNullOrEmpty(video.mimeType) ? "video/mp4" : video.mimeType;
                context.Response.Headers.Add("Accept-Ranges", "bytes");
                context.Response.Headers.Add("Cache-Control", "public, max-age=3600");

                string contentRange = response.Headers["Content-Range"];
                if (!string.IsNullOrEmpty(contentRange)) context.Response.Headers.Add("Content-Range", contentRange);

                long length = response.ContentLength;
                if (length > 0) context.Response.ContentLength64 = length;

                using (Stream stream = response.GetResponseStream())
                {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = stream.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        context.Response.OutputStream.Write(buffer, 0, read);
                    }
                }
            }
        }
        catch (WebException ex)
        {
            HttpWebResponse error = ex.Response as HttpWebResponse;
            if (error != null && error.StatusCode == HttpStatusCode.NotFound)
                WriteError(context, 404, "El archivo ya no existe.");
            else
                WriteError(context, 502, "No se pudo obtener el video desde R2: " + ex.Message);
        }
        catch (Exception ex)
        {
            WriteError(context, 500, "No se pudo servir el video: " + ex.Message);
        }
    }

    private static void SaveR2Text(string key, string text)
    {
        if (!r2Enabled) return;
        try
        {
            R2PutObject(r2Prefix + "/" + key, Encoding.UTF8.GetBytes(text), "application/json; charset=utf-8");
        }
        catch (Exception ex)
        {
            Console.WriteLine("R2 save error (" + key + "): " + ex.Message);
        }
    }

    /* Persistencia */

    private static void LoadData()
    {
        lock (DataLock)
        {
            users = ReadList<UserAccount>(usersFile);
            videos = ReadList<VideoRecord>(videosFile);
            sessions = ReadList<SessionRecord>(sessionsFile);

            List<UserAccount> remoteUsers = ReadR2List<UserAccount>("data/users.json");
            List<VideoRecord> remoteVideos = ReadR2List<VideoRecord>("data/videos.json");
            List<SessionRecord> remoteSessions = ReadR2List<SessionRecord>("data/sessions.json");

            if (remoteUsers != null) users = remoteUsers;
            if (remoteVideos != null) videos = remoteVideos;
            if (remoteSessions != null) sessions = remoteSessions;

            if (users.Count > 0 && !users.Exists(u => u.isAdmin)) users[0].isAdmin = true;
        }
    }

    private static List<T> ReadList<T>(string path)
    {
        try
        {
            if (!File.Exists(path)) return new List<T>();
            List<T> list = Json.Deserialize<List<T>>(File.ReadAllText(path, Encoding.UTF8));
            return list ?? new List<T>();
        }
        catch (Exception)
        {
            return new List<T>();
        }
    }

    private static List<T> ReadR2List<T>(string key)
    {
        if (!r2Enabled) return null;
        string text = R2GetText(r2Prefix + "/" + key);
        if (text == null) return null;
        try
        {
            return Json.Deserialize<List<T>>(text) ?? new List<T>();
        }
        catch (Exception)
        {
            return null;
        }
    }

    private static void SaveUsers()
    {
        string text = Json.Serialize(users);
        File.WriteAllText(usersFile, text, Encoding.UTF8);
        SaveR2Text("data/users.json", text);
    }

    private static void SaveVideos()
    {
        string text = Json.Serialize(videos);
        File.WriteAllText(videosFile, text, Encoding.UTF8);
        SaveR2Text("data/videos.json", text);
    }

    private static void SaveSessions()
    {
        string text = Json.Serialize(sessions);
        File.WriteAllText(sessionsFile, text, Encoding.UTF8);
        SaveR2Text("data/sessions.json", text);
    }

    /* Utilidades */

    private static string NewId()
    {
        return Guid.NewGuid().ToString("N");
    }

    private static string NewToken()
    {
        return Convert.ToBase64String(RandomBytes(32)).Replace("+", "-").Replace("/", "_").Replace("=", "");
    }

    private static byte[] RandomBytes(int count)
    {
        byte[] bytes = new byte[count];
        using (RNGCryptoServiceProvider rng = new RNGCryptoServiceProvider())
        {
            rng.GetBytes(bytes);
        }
        return bytes;
    }

    private static string Now()
    {
        return DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ");
    }

    private static string Clean(string value, int max)
    {
        if (string.IsNullOrEmpty(value)) return "";
        string result = value.Trim().Replace("\r", " ").Replace("\n", " ").Replace("<", "").Replace(">", "");
        while (result.Contains("  ")) result = result.Replace("  ", " ");
        return result.Length > max ? result.Substring(0, max) : result;
    }

    private static string DecodeHeader(string value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        try
        {
            return Encoding.UTF8.GetString(Convert.FromBase64String(value));
        }
        catch (Exception)
        {
            try { return Uri.UnescapeDataString(value); }
            catch (Exception) { return value; }
        }
    }

    private static string Hash(string password, string saltBase64)
    {
        byte[] salt = Convert.FromBase64String(saltBase64);
        Rfc2898DeriveBytes pbkdf2 = new Rfc2898DeriveBytes(password, salt, Pbkdf2Iterations);
        return Convert.ToBase64String(pbkdf2.GetBytes(32));
    }

    private static bool Verify(string password, UserAccount user)
    {
        try
        {
            string attempt = Hash(password, user.salt);
            string expected = user.passwordHash;
            if (attempt.Length != expected.Length) return false;
            int diff = 0;
            for (int i = 0; i < attempt.Length; i++) diff |= attempt[i] ^ expected[i];
            return diff == 0;
        }
        catch (Exception)
        {
            return false;
        }
    }

    private static string ExtensionFor(string mime)
    {
        string value = (mime ?? "").ToLowerInvariant();
        if (value.Contains("webm")) return ".webm";
        if (value.Contains("ogg")) return ".ogv";
        if (value.Contains("quicktime")) return ".mov";
        if (value.Contains("matroska")) return ".mkv";
        return ".mp4";
    }

    private static void AddCors(HttpListenerContext context)
    {
        HttpListenerResponse response = context.Response;
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        response.Headers.Add("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Title, X-Author, X-Duration, X-Client-Id");
        response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        response.Headers.Add("Cache-Control", "no-store");
    }

    private static void WriteJson(HttpListenerContext context, int status, object data)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(Json.Serialize(data));
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json; charset=utf-8";
        context.Response.ContentLength64 = bytes.Length;
        AddCors(context);
        context.Response.OutputStream.Write(bytes, 0, bytes.Length);
    }

    private static void WriteError(HttpListenerContext context, int status, string message)
    {
        WriteJson(context, status, new { error = message });
    }

    private static byte[] ReadBody(HttpListenerRequest request, int maxBytes)
    {
        using (MemoryStream stream = new MemoryStream())
        {
            byte[] buffer = new byte[8192];
            int total = 0;
            int read;
            while ((read = request.InputStream.Read(buffer, 0, buffer.Length)) > 0)
            {
                total += read;
                if (total > maxBytes) throw new InvalidOperationException("El archivo supera el límite permitido.");
                stream.Write(buffer, 0, read);
            }
            return stream.ToArray();
        }
    }

    private static Dictionary<string, object> ParseJson(byte[] bytes)
    {
        string text = Encoding.UTF8.GetString(bytes);
        if (string.IsNullOrWhiteSpace(text)) return new Dictionary<string, object>();
        object parsed = Json.DeserializeObject(text);
        return parsed as Dictionary<string, object> ?? new Dictionary<string, object>();
    }

    private static string StringValue(Dictionary<string, object> data, string key)
    {
        if (!data.ContainsKey(key) || data[key] == null) return "";
        return Convert.ToString(data[key]);
    }

    private static UserAccount CurrentUser(HttpListenerContext context)
    {
        string header = context.Request.Headers["Authorization"];
        if (string.IsNullOrEmpty(header) || !header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return null;
        string token = header.Substring(7).Trim();
        lock (DataLock)
        {
            SessionRecord session = sessions.Find(s => s.token == token);
            if (session == null) return null;
            return users.Find(u => u.id == session.userId);
        }
    }

    private static string LikeIdentity(HttpListenerContext context)
    {
        UserAccount user = CurrentUser(context);
        if (user != null) return "u:" + user.id;

        string client = Clean(context.Request.Headers["X-Client-Id"], 64);
        if (!System.Text.RegularExpressions.Regex.IsMatch(client, "^[A-Za-z0-9_-]{8,64}$")) return "";
        return "g:" + client;
    }

    private static bool RequireUser(HttpListenerContext context, out UserAccount user)
    {
        user = CurrentUser(context);
        if (user == null)
        {
            WriteError(context, 401, "Inicia sesión para continuar.");
            return false;
        }
        return true;
    }

    private static string ClientIp(HttpListenerContext context)
    {
        return context.Request.RemoteEndPoint != null ? context.Request.RemoteEndPoint.Address.ToString() : "local";
    }

    private static bool RateLimited(Dictionary<string, List<DateTime>> log, string ip, int max, int minutes)
    {
        DateTime now = DateTime.UtcNow;
        List<DateTime> hits;
        if (!log.TryGetValue(ip, out hits))
        {
            hits = new List<DateTime>();
            log[ip] = hits;
        }
        hits.RemoveAll(t => (now - t).TotalMinutes > minutes);
        if (hits.Count >= max) return true;
        hits.Add(now);
        return false;
    }

    /* Enrutado */

    private static void Handle(HttpListenerContext context)
    {
        string path = Uri.UnescapeDataString(context.Request.Url.AbsolutePath);
        if (context.Request.HttpMethod == "OPTIONS")
        {
            context.Response.StatusCode = 204;
            AddCors(context);
            return;
        }

        if (path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
        {
            HandleApi(context, path);
            return;
        }

        ServeStatic(context, path);
    }

    private static void HandleApi(HttpListenerContext context, string path)
    {
        string method = context.Request.HttpMethod;

        if (path == "/api/config" && method == "GET")
        {
            WriteJson(context, 200, new
            {
                maxSeconds = MaxSeconds,
                maxBytes = MaxBytes,
                requireAuth = true,
                storage = r2Enabled ? "r2" : "local",
                title = "Studio Player Netza Community"
            });
            return;
        }

        if (path == "/api/health" && method == "GET")
        {
            WriteJson(context, 200, new { ok = true, users = users.Count, videos = videos.Count, storage = r2Enabled ? "r2" : "local" });
            return;
        }

        if (path == "/api/register" && method == "POST")
        {
            HandleRegister(context);
            return;
        }

        if (path == "/api/login" && method == "POST")
        {
            HandleLogin(context);
            return;
        }

        if (path == "/api/me" && method == "GET")
        {
            UserAccount user;
            if (!RequireUser(context, out user)) return;
            WriteJson(context, 200, PublicUser(user));
            return;
        }

        if (path == "/api/videos" && method == "GET")
        {
            UserAccount viewer = CurrentUser(context);
            string likeKey = LikeIdentity(context);
            List<object> result = new List<object>();
            lock (DataLock)
            {
                for (int i = videos.Count - 1; i >= 0; i--)
                {
                    VideoRecord video = videos[i];
                    bool canDelete = viewer != null && (viewer.isAdmin || viewer.id == video.userId);
                    result.Add(PublicVideo(video, canDelete, likeKey));
                }
            }
            WriteJson(context, 200, new { videos = result });
            return;
        }

        if (path == "/api/videos" && method == "POST")
        {
            HandleUpload(context);
            return;
        }

        if (path.StartsWith("/api/videos/", StringComparison.OrdinalIgnoreCase) && path.EndsWith("/view", StringComparison.OrdinalIgnoreCase) && method == "POST")
        {
            string id = path.Substring("/api/videos/".Length, path.Length - "/api/videos/".Length - "/view".Length).Trim('/');
            lock (DataLock)
            {
                VideoRecord video = videos.Find(v => v.id == id);
                if (video == null) { WriteError(context, 404, "Video no encontrado."); return; }
                video.views += 1;
                SaveVideos();
            }
            WriteJson(context, 200, new { ok = true });
            return;
        }

        if (path.StartsWith("/api/videos/", StringComparison.OrdinalIgnoreCase) && path.EndsWith("/like", StringComparison.OrdinalIgnoreCase) && method == "POST")
        {
            string id = path.Substring("/api/videos/".Length, path.Length - "/api/videos/".Length - "/like".Length).Trim('/');
            string likeKey = LikeIdentity(context);
            if (string.IsNullOrEmpty(likeKey))
            {
                WriteError(context, 401, "Inicia sesión o activa el modo invitado para dar Me gusta.");
                return;
            }

            lock (DataLock)
            {
                VideoRecord video = videos.Find(v => v.id == id);
                if (video == null) { WriteError(context, 404, "Video no encontrado."); return; }
                if (video.likedBy == null) video.likedBy = new List<string>();

                bool liked = video.likedBy.Contains(likeKey);
                if (liked) video.likedBy.Remove(likeKey);
                else video.likedBy.Add(likeKey);
                SaveVideos();

                WriteJson(context, 200, new { ok = true, liked = !liked, likes = video.likedBy.Count });
            }
            return;
        }

        if (path.StartsWith("/api/videos/", StringComparison.OrdinalIgnoreCase) && path.EndsWith("/file", StringComparison.OrdinalIgnoreCase) && method == "GET")
        {
            string id = path.Substring("/api/videos/".Length, path.Length - "/api/videos/".Length - "/file".Length).Trim('/');
            ServeVideoFile(context, id);
            return;
        }

        if (path.StartsWith("/api/videos/", StringComparison.OrdinalIgnoreCase) && method == "DELETE")
        {
            string id = path.Substring("/api/videos/".Length).Trim('/');
            HandleDelete(context, id);
            return;
        }

        WriteError(context, 404, "Ruta no encontrada.");
    }

    private static object PublicUser(UserAccount user)
    {
        return new
        {
            id = user.id,
            username = user.username,
            displayName = user.displayName,
            isAdmin = user.isAdmin
        };
    }

    private static object PublicVideo(VideoRecord video, bool canDelete, string likeKey)
    {
        List<string> likedBy = video.likedBy ?? new List<string>();
        bool liked = !string.IsNullOrEmpty(likeKey) && likedBy.Contains(likeKey);
        return new
        {
            id = video.id,
            title = video.title,
            author = video.author,
            size = video.size,
            duration = video.duration,
            createdAt = video.createdAt,
            views = video.views,
            likes = likedBy.Count,
            liked = liked,
            url = "/api/videos/" + video.id + "/file",
            canDelete = canDelete
        };
    }

    private static void HandleRegister(HttpListenerContext context)
    {
        string ip = ClientIp(context);
        if (RateLimited(loginFails, "reg:" + ip, 8, 60))
        {
            WriteError(context, 429, "Demasiados intentos de registro. Espera un minuto.");
            return;
        }

        Dictionary<string, object> data;
        try { data = ParseJson(ReadBody(context.Request, 8192)); }
        catch (Exception ex) { WriteError(context, 400, ex.Message); return; }

        string username = Clean(StringValue(data, "username"), 20).ToLowerInvariant();
        string password = StringValue(data, "password");
        string displayName = Clean(StringValue(data, "displayName"), 30);

        if (!System.Text.RegularExpressions.Regex.IsMatch(username, "^[a-z0-9_.-]{3,20}$"))
        {
            WriteError(context, 400, "El usuario debe tener entre 3 y 20 letras, números, puntos, guiones o guiones bajos.");
            return;
        }
        if (password.Length < 6)
        {
            WriteError(context, 400, "La contraseña debe tener al menos 6 caracteres.");
            return;
        }
        if (string.IsNullOrEmpty(displayName)) displayName = username;

        UserAccount user;
        lock (DataLock)
        {
            if (users.Exists(u => u.username == username))
            {
                WriteError(context, 409, "Ese nombre de usuario ya existe.");
                return;
            }
            string salt = Convert.ToBase64String(RandomBytes(16));
            user = new UserAccount
            {
                id = NewId(),
                username = username,
                displayName = displayName,
                salt = salt,
                passwordHash = Hash(password, salt),
                isAdmin = users.Count == 0,
                createdAt = Now()
            };
            users.Add(user);
            SaveUsers();
        }

        string token = CreateSession(user.id);
        WriteJson(context, 201, new { token = token, user = PublicUser(user) });
    }

    private static void HandleLogin(HttpListenerContext context)
    {
        string ip = ClientIp(context);
        if (RateLimited(loginFails, "login:" + ip, 10, 10))
        {
            WriteError(context, 429, "Demasiados intentos fallidos. Espera 10 minutos.");
            return;
        }

        Dictionary<string, object> data;
        try { data = ParseJson(ReadBody(context.Request, 8192)); }
        catch (Exception ex) { WriteError(context, 400, ex.Message); return; }

        string username = Clean(StringValue(data, "username"), 20).ToLowerInvariant();
        string password = StringValue(data, "password");

        UserAccount user = null;
        lock (DataLock) user = users.Find(u => u.username == username);

        if (user == null || !Verify(password, user))
        {
            RateLimited(loginFails, "fail:" + ip, 10, 10);
            WriteError(context, 401, "Usuario o contraseña incorrectos.");
            return;
        }

        string token = CreateSession(user.id);
        WriteJson(context, 200, new { token = token, user = PublicUser(user) });
    }

    private static string CreateSession(string userId)
    {
        string token = NewToken();
        lock (DataLock)
        {
            string cutoff = DateTime.UtcNow.AddDays(-30).ToString("yyyy-MM-ddTHH:mm:ssZ");
            sessions.RemoveAll(s => string.CompareOrdinal(s.createdAt, cutoff) < 0);
            sessions.Add(new SessionRecord { token = token, userId = userId, createdAt = Now() });
            SaveSessions();
        }
        return token;
    }

    private static void HandleUpload(HttpListenerContext context)
    {
        UserAccount user;
        if (!RequireUser(context, out user)) return;

        string ip = ClientIp(context);
        if (RateLimited(uploadLog, ip, 10, 10))
        {
            WriteError(context, 429, "Has subido muchos videos seguidos. Espera 10 minutos.");
            return;
        }

        string mime = (context.Request.ContentType ?? "video/mp4").Split(';')[0].Trim().ToLowerInvariant();
        if (!mime.StartsWith("video/"))
        {
            WriteError(context, 415, "Solo se admiten archivos de video.");
            return;
        }

        double duration;
        if (!double.TryParse(context.Request.Headers["X-Duration"], out duration)) duration = 0;
        if (duration > MaxSeconds + 0.5)
        {
            WriteError(context, 413, "El video dura más de " + MaxSeconds + " segundos.");
            return;
        }

        byte[] body;
        try { body = ReadBody(context.Request, MaxBytes + 1024); }
        catch (Exception ex) { WriteError(context, 413, ex.Message); return; }

        if (body.Length == 0 || body.Length > MaxBytes)
        {
            WriteError(context, 413, "El video debe pesar menos de " + (MaxBytes / 1024 / 1024) + " MB.");
            return;
        }

        string title = Clean(DecodeHeader(context.Request.Headers["X-Title"]), 60);
        string author = Clean(DecodeHeader(context.Request.Headers["X-Author"]), 30);
        if (string.IsNullOrEmpty(title)) title = "Video sin título";
        if (string.IsNullOrEmpty(author)) author = user.displayName;

        string id = NewId();
        string storedName = id + ExtensionFor(mime);
        string filePath = Path.Combine(uploadsDir, storedName);
        string objectKey = r2Prefix + "/videos/" + storedName;

        try
        {
            if (r2Enabled)
                R2PutObject(objectKey, body, mime);
            else
                File.WriteAllBytes(filePath, body);
        }
        catch (Exception ex)
        {
            WriteError(context, 500, "No se pudo guardar el video: " + ex.Message);
            return;
        }

        VideoRecord record = new VideoRecord
        {
            id = id,
            title = title,
            author = author,
            userId = user.id,
            storedName = storedName,
            mimeType = mime,
            size = body.Length,
            duration = duration,
            createdAt = Now(),
            views = 0,
            likedBy = new List<string>(),
            storage = r2Enabled ? "r2" : "local",
            objectKey = r2Enabled ? objectKey : null
        };

        lock (DataLock)
        {
            videos.Add(record);
            SaveVideos();
        }

        WriteJson(context, 201, PublicVideo(record, true, LikeIdentity(context)));
    }

    private static void ServeVideoFile(HttpListenerContext context, string id)
    {
        VideoRecord video;
        lock (DataLock) video = videos.Find(v => v.id == id);
        if (video == null)
        {
            WriteError(context, 404, "Video no encontrado.");
            return;
        }

        if (video.storage == "r2")
        {
            if (!r2Enabled)
            {
                WriteError(context, 503, "El almacenamiento R2 no está configurado.");
                return;
            }
            if (string.IsNullOrEmpty(video.objectKey))
            {
                WriteError(context, 404, "El archivo ya no existe.");
                return;
            }
            R2ProxyVideo(context, video);
            return;
        }

        string filePath = Path.Combine(uploadsDir, video.storedName);
        if (!File.Exists(filePath))
        {
            WriteError(context, 404, "El archivo ya no existe.");
            return;
        }

        FileStream stream = null;
        try
        {
            stream = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            long length = stream.Length;
            long start = 0;
            long end = length - 1;
            bool partial = false;
            string range = context.Request.Headers["Range"];

            if (!string.IsNullOrEmpty(range) && range.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
            {
                string[] parts = range.Substring(6).Trim().Split('-');
                try
                {
                    if (parts.Length > 0 && parts[0].Length > 0) start = long.Parse(parts[0]);
                    if (parts.Length > 1 && parts[1].Length > 0) end = long.Parse(parts[1]);
                    if (end >= length) end = length - 1;
                    if (start < 0 || start > end || start >= length) start = -1;
                    if (start >= 0) partial = true;
                }
                catch (Exception)
                {
                    partial = false;
                    start = 0;
                    end = length - 1;
                }
            }

            context.Response.StatusCode = partial ? 206 : 200;
            context.Response.ContentType = string.IsNullOrEmpty(video.mimeType) ? "video/mp4" : video.mimeType;
            context.Response.Headers.Add("Accept-Ranges", "bytes");
            context.Response.Headers.Add("Cache-Control", "public, max-age=3600");
            if (partial) context.Response.Headers.Add("Content-Range", "bytes " + start + "-" + end + "/" + length);
            context.Response.ContentLength64 = end - start + 1;
            AddCors(context);

            stream.Position = start;
            byte[] buffer = new byte[16384];
            long remaining = end - start + 1;
            while (remaining > 0)
            {
                int wanted = (int)Math.Min(buffer.Length, remaining);
                int read = stream.Read(buffer, 0, wanted);
                if (read == 0) break;
                context.Response.OutputStream.Write(buffer, 0, read);
                remaining -= read;
            }
        }
        catch (Exception ex)
        {
            try { WriteError(context, 500, "No se pudo servir el video: " + ex.Message); }
            catch (Exception) { }
        }
        finally
        {
            if (stream != null) stream.Dispose();
        }
    }

    private static void HandleDelete(HttpListenerContext context, string id)
    {
        UserAccount user;
        if (!RequireUser(context, out user)) return;

        VideoRecord video;
        lock (DataLock) video = videos.Find(v => v.id == id);
        if (video == null)
        {
            WriteError(context, 404, "Video no encontrado.");
            return;
        }
        if (!user.isAdmin && video.userId != user.id)
        {
            WriteError(context, 403, "Solo el autor o un administrador puede eliminar este video.");
            return;
        }

        lock (DataLock)
        {
            videos.Remove(video);
            SaveVideos();
        }

        if (video.storage == "r2" && !string.IsNullOrEmpty(video.objectKey))
        {
            R2DeleteObject(video.objectKey);
        }
        else
        {
            try
            {
                string filePath = Path.Combine(uploadsDir, video.storedName);
                if (File.Exists(filePath)) File.Delete(filePath);
            }
            catch (Exception) { }
        }

        WriteJson(context, 200, new { ok = true });
    }

    private static void ServeStatic(HttpListenerContext context, string path)
    {
        if (!path.StartsWith("/", StringComparison.Ordinal)) path = "/" + path;
        if (path == "/" || path == "/index") path = "/index.html";

        string relative = path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        string fullPath;
        try
        {
            fullPath = Path.GetFullPath(Path.Combine(root, relative));
        }
        catch (Exception)
        {
            WriteError(context, 400, "Ruta no válida.");
            return;
        }

        string separator = Path.DirectorySeparatorChar.ToString();
        string rootWithSeparator = root.EndsWith(separator, StringComparison.Ordinal)
            ? root
            : root + separator;
        if (!fullPath.StartsWith(rootWithSeparator, StringComparison.OrdinalIgnoreCase))
        {
            WriteError(context, 403, "Acceso denegado.");
            return;
        }

        if (!File.Exists(fullPath))
        {
            WriteError(context, 404, "Archivo no encontrado.");
            return;
        }

        string extension = Path.GetExtension(fullPath);
        string contentType;
        if (!MimeTypes.TryGetValue(extension, out contentType)) contentType = "application/octet-stream";

        FileStream stream = null;
        try
        {
            stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
            context.Response.StatusCode = 200;
            context.Response.ContentType = contentType;
            context.Response.ContentLength64 = stream.Length;
            context.Response.Headers.Add("Cache-Control", "no-cache");
            bool head = string.Equals(context.Request.HttpMethod, "HEAD", StringComparison.OrdinalIgnoreCase);
            byte[] buffer = new byte[16384];
            int read;
            while (!head && (read = stream.Read(buffer, 0, buffer.Length)) > 0)
            {
                context.Response.OutputStream.Write(buffer, 0, read);
            }
        }
        catch (Exception ex)
        {
            try { WriteError(context, 500, ex.Message); }
            catch (Exception) { }
        }
        finally
        {
            if (stream != null) stream.Dispose();
        }
    }
}

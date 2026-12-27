# Scrambles the map maker so a decompiler gives a mess.
# It renames the classes and methods of the tool itself (org.redrune.maps).
# The game client, the libraries and the field names are left as they are, so the tool keeps working.

# Only rename names. Do not remove or re-order code: the client loads classes by name and that must not change.
-dontshrink
-dontoptimize
-keepattributes *
-dontnote
-dontwarn
-ignorewarnings

# Keep the names of everything that is NOT the tool: the game client and the libraries.
# The ",**" after the "!" is needed, or the rule keeps nothing (a lone "!" matches nothing in ProGuard).
# The game client reads its own classes by name, so its members are kept as well.
-keepnames class !org.redrune.maps.**,** { *; }

# The launcher (started by Windows) and the one door it opens into the tool, both by name.
-keep public class MapMaker { public static void main(java.lang.String[]); }
-keep public class org.redrune.maps.MainKt { public static void main(java.lang.String[]); }

# The tool saves and reads maps as JSON by field name, and the web page reads the same names.
# Keep the field names, but let the class and method names be scrambled.
-keepclassmembernames class org.redrune.maps.** { <fields>; }

# Things stored by their name must keep it.
-keepclassmembers enum * { public static **[] values(); public static ** valueOf(java.lang.String); }

# Native methods are bound by name by the graphics card drivers.
-keepclasseswithmembernames,includedescriptorclasses class * { native <methods>; }

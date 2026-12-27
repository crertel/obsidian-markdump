{
  description = "Markdump, an Obsidian plugin that exports one note to Markdown, Typst, and PDF";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems =
        f:
        nixpkgs.lib.genAttrs systems (
          system:
          f {
            inherit system;
            pkgs = import nixpkgs { inherit system; };
          }
        );
    in
    {
      packages = forAllSystems (
        { pkgs, ... }:
        {
          default = pkgs.buildNpmPackage {
            pname = "obsidian-markdump";
            version = "0.1.0";
            src = ./.;
            npmDepsHash = "sha256-DAW+axqIns7eD2dpiQKqeanMqcZ4Hdt1Zds2ZeGTd5E=";

            nativeBuildInputs = [ pkgs.typst ];

            TYPST_FONT_PATHS = "${pkgs.liberation_ttf}/share/fonts/truetype";
            MARKDUMP_TYPST_FONT = "Liberation Serif";
            MARKDUMP_REQUIRE_TYPST = "1";

            buildPhase = ''
              runHook preBuild
              npm test
              npm run lint
              npm run build
              runHook postBuild
            '';

            installPhase = ''
              runHook preInstall
              mkdir -p $out
              cp main.js manifest.json styles.css $out/
              runHook postInstall
            '';

            meta = {
              description = "Export an Obsidian note to Markdown with embeds inlined, plus Typst and PDF";
              license = pkgs.lib.licenses.mit;
            };
          };
        }
      );

      checks = forAllSystems (
        { system, ... }:
        {
          default = self.packages.${system}.default;
        }
      );

      devShells = forAllSystems (
        { pkgs, ... }:
        {
          default = pkgs.mkShell {
            packages = with pkgs; [
              nodejs_22
              typst
              liberation_ttf
              typescript-language-server
              nil
              nixfmt
            ];

            TYPST_FONT_PATHS = "${pkgs.liberation_ttf}/share/fonts/truetype";
            MARKDUMP_TYPST_FONT = "Liberation Serif";
            MARKDUMP_REQUIRE_TYPST = "1";

            shellHook = ''
              echo "markdump"
              echo "  npm test"
              echo "  npm run build"
            '';
          };
        }
      );

      formatter = forAllSystems (
        { pkgs, ... }:
        pkgs.writeShellApplication {
          name = "markdump-fmt";
          runtimeInputs = [ pkgs.nixfmt ];
          text = ''
            nixfmt flake.nix
          '';
        }
      );
    };
}

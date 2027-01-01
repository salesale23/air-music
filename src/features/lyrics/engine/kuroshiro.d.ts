declare module "kuroshiro" {
  interface KuroshiroConvertOptions {
    romajiSystem: "hepburn";
    to: "romaji";
    mode: "spaced";
  }

  interface KuroshiroInstance {
    convert(text: string, options: KuroshiroConvertOptions): Promise<string>;
    init(analyzer: unknown): Promise<void>;
  }

  const Kuroshiro: new () => KuroshiroInstance;
  export default Kuroshiro;
}

declare module "kuroshiro-analyzer-kuromoji" {
  interface AnalyzerOptions {
    dictPath?: string;
  }

  const Analyzer: new (options?: AnalyzerOptions) => {
    parse: (text: string) => Promise<unknown>;
    init: () => Promise<void>;
  };
  export default Analyzer;
}

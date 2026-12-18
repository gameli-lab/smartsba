// Q8. Skip & Find (break / continue)
// Write a single program that:
// Prints numbers from 1 to 50, skipping all odd numbers using continue
// Then finds and prints the first number between 1 and 1000 divisible by both 7 and 11, using break to exit once found

public class GP4_5261000444_8 {
    public static void main(String[] args) {
        for(byte i = 0; i < 51; i++){
            if(i % 2 == 1) {
                continue;
            }
            System.out.println(i);
        }
        System.out.println();
        System.out.println("=======================================");
        System.out.println();
        for(int j = 1; j < 1000; j++){
            if(j % 7 == 0 && j % 11 == 0){
                break;
            }
            System.out.println(j);
            
        }
    }
}